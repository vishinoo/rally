-- Rally V1 server logic. Every function here is the ONLY way to perform its
-- write: clients have no INSERT/UPDATE grants on the tables these touch.
-- All SECURITY DEFINER functions pin search_path = '' and qualify names.

-- ================================================================ helpers
create or replace function public.server_now() returns timestamptz
language sql stable set search_path = '' as $$ select now() $$;

create or replace function public.is_room_member(p_room uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.room_members m
    where m.room_id = p_room and m.user_id = p_user and m.banned_at is null
  )
$$;

create or replace function public.room_role_of(p_room uuid, p_user uuid default auth.uid())
returns public.room_role language sql stable security definer set search_path = '' as $$
  select m.role from public.room_members m
  where m.room_id = p_room and m.user_id = p_user and m.banned_at is null
$$;

create or replace function public.can_view_room(p_room uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.rooms r
    where r.id = p_room and r.archived_at is null
      and (r.visibility = 'public' or public.is_room_member(r.id, auth.uid()))
  )
$$;

create or replace function public.are_friends(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and least(f.requester_id, f.addressee_id) = least(a, b)
      and greatest(f.requester_id, f.addressee_id) = greatest(a, b)
  )
$$;

create or replace function public.is_challenge_member(p_challenge uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.challenge_participants p
    where p.challenge_id = p_challenge and p.user_id = p_user
  ) or exists (
    select 1 from public.challenges c
    where c.id = p_challenge and c.room_id is not null and public.is_room_member(c.room_id, p_user)
  )
$$;

create or replace function public.require_auth() returns uuid
language plpgsql stable set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  return uid;
end $$;

-- ================================================================ internal writers
create or replace function public.track(p_user uuid, p_name text, p_props jsonb default '{}')
returns void language sql security definer set search_path = '' as $$
  insert into public.analytics_events (user_id, name, props) values (p_user, p_name, coalesce(p_props, '{}'));
$$;

create or replace function public.notify(p_user uuid, p_actor uuid, p_type text, p_payload jsonb default '{}')
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, actor_id, type, payload)
  select p_user, p_actor, p_type, coalesce(p_payload, '{}')
  where p_user is distinct from p_actor;
$$;

create or replace function public.log_activity(p_room uuid, p_actor uuid, p_type text, p_payload jsonb default '{}')
returns void language sql security definer set search_path = '' as $$
  insert into public.activity_events (room_id, actor_id, type, payload) values (p_room, p_actor, p_type, coalesce(p_payload, '{}'));
$$;

-- Points are awarded exactly once per (user, reason, source_key). Returns
-- true if this call created the transaction.
create or replace function public.award_points(p_user uuid, p_amount integer, p_reason text, p_source_key text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare inserted integer;
begin
  if p_amount = 0 then return false; end if;
  insert into public.point_transactions (user_id, amount, reason, source_key)
  values (p_user, p_amount, p_reason, p_source_key)
  on conflict (user_id, reason, source_key) do nothing;
  get diagnostics inserted = row_count;
  if inserted = 1 then
    update public.profiles set total_points = total_points + p_amount where id = p_user;
    return true;
  end if;
  return false;
end $$;

create or replace function public.grant_achievement(p_user uuid, p_slug text)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.achievements; inserted integer;
begin
  select * into a from public.achievements where slug = p_slug;
  if a.id is null then return; end if;
  insert into public.user_achievements (user_id, achievement_id) values (p_user, a.id)
  on conflict do nothing;
  get diagnostics inserted = row_count;
  if inserted = 1 then
    perform public.notify(p_user, null, 'achievement_earned', jsonb_build_object('slug', a.slug, 'name', a.name));
  end if;
end $$;

create or replace function public.check_achievements(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.profiles; kept integer;
begin
  select * into p from public.profiles where id = p_user;
  if p.sessions_completed >= 1 then perform public.grant_achievement(p_user, 'first_session'); end if;
  if p.sessions_completed >= 10 then perform public.grant_achievement(p_user, 'ten_sessions'); end if;
  if p.sessions_completed >= 50 then perform public.grant_achievement(p_user, 'fifty_sessions'); end if;
  if p.longest_streak >= 7 then perform public.grant_achievement(p_user, 'streak_7'); end if;
  if p.longest_streak >= 30 then perform public.grant_achievement(p_user, 'streak_30'); end if;
  if p.challenges_completed >= 1 then perform public.grant_achievement(p_user, 'first_challenge'); end if;
  select count(*) into kept from public.focus_participants where user_id = p_user and phone_away_kept;
  if kept >= 10 then perform public.grant_achievement(p_user, 'phone_free_10'); end if;
end $$;

-- Streak: a "study day" is a local date (profile timezone) on which the user
-- finalized a counted session. +5 per new day, +50 on every 7th consecutive day.
create or replace function public.register_study_day(p_user uuid, p_at timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.profiles; d date; new_streak integer;
begin
  select * into p from public.profiles where id = p_user for update;
  d := (p_at at time zone coalesce(nullif(p.timezone, ''), 'UTC'))::date;
  if p.last_study_date = d then return; end if;
  if p.last_study_date = d - 1 then new_streak := p.current_streak + 1; else new_streak := 1; end if;
  update public.profiles
     set current_streak = new_streak,
         longest_streak = greatest(longest_streak, new_streak),
         last_study_date = d
   where id = p_user;
  perform public.award_points(p_user, 5, 'streak_day', d::text);
  if new_streak % 7 = 0 then
    perform public.award_points(p_user, 50, 'streak_week', d::text);
  end if;
end $$;

-- ================================================================ profiles
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare base text; candidate text; n integer := 0;
begin
  base := lower(regexp_replace(coalesce(
    new.raw_user_meta_data ->> 'username',
    split_part(coalesce(new.email, ''), '@', 1),
    'student'), '[^a-zA-Z0-9_]', '', 'g'));
  if char_length(base) < 3 then base := 'student'; end if;
  base := left(base, 18);
  candidate := base;
  while exists (select 1 from public.profiles where username = candidate) loop
    n := n + 1;
    candidate := base || n::text;
  end loop;
  insert into public.profiles (id, username, display_name)
  values (new.id, candidate, coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''));
  perform public.track(new.id, 'account_created');
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ================================================================ friends
create or replace function public.send_friend_request(p_user uuid)
returns public.friendships language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); f public.friendships;
begin
  if p_user = uid then raise exception 'cannot befriend yourself'; end if;
  select * into f from public.friendships
   where least(requester_id, addressee_id) = least(uid, p_user)
     and greatest(requester_id, addressee_id) = greatest(uid, p_user);
  if f.id is not null then
    if f.status = 'pending' and f.addressee_id = uid then
      update public.friendships set status = 'accepted', responded_at = now() where id = f.id returning * into f;
      perform public.notify(p_user, uid, 'friend_accepted', '{}');
    elsif f.status = 'declined' and f.requester_id = uid then
      update public.friendships set status = 'pending', created_at = now(), responded_at = null where id = f.id returning * into f;
      perform public.notify(p_user, uid, 'friend_request', jsonb_build_object('friendship_id', f.id));
    end if;
    return f;
  end if;
  insert into public.friendships (requester_id, addressee_id) values (uid, p_user) returning * into f;
  perform public.notify(p_user, uid, 'friend_request', jsonb_build_object('friendship_id', f.id));
  return f;
end $$;

create or replace function public.respond_friend_request(p_friendship uuid, p_accept boolean)
returns public.friendships language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); f public.friendships;
begin
  update public.friendships
     set status = case when p_accept then 'accepted'::public.friendship_status else 'declined'::public.friendship_status end,
         responded_at = now()
   where id = p_friendship and addressee_id = uid and status = 'pending'
  returning * into f;
  if f.id is null then raise exception 'no pending request'; end if;
  if p_accept then perform public.notify(f.requester_id, uid, 'friend_accepted', '{}'); end if;
  return f;
end $$;

create or replace function public.remove_friend(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth();
begin
  delete from public.friendships
   where least(requester_id, addressee_id) = least(uid, p_user)
     and greatest(requester_id, addressee_id) = greatest(uid, p_user);
end $$;

-- Friend invite by the inviter's username link: rally.app/u/<username>
create or replace function public.befriend_by_username(p_username text)
returns public.friendships language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
  select id into target from public.profiles where username = p_username::extensions.citext;
  if target is null then raise exception 'user not found'; end if;
  return public.send_friend_request(target);
end $$;

-- ================================================================ rooms
create or replace function public.create_room(
  p_name text, p_description text default '', p_visibility public.room_visibility default 'private',
  p_theme text default 'library', p_rules text default '', p_default_duration integer default 1500)
returns public.rooms language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); r public.rooms;
begin
  insert into public.rooms (owner_id, name, description, visibility, theme, rules, default_duration_seconds)
  values (uid, trim(p_name), coalesce(p_description, ''), p_visibility, p_theme, coalesce(p_rules, ''), p_default_duration)
  returning * into r;
  insert into public.room_members (room_id, user_id, role) values (r.id, uid, 'owner');
  perform public.log_activity(r.id, uid, 'room_created', jsonb_build_object('name', r.name));
  perform public.track(uid, 'room_created', jsonb_build_object('room_id', r.id, 'visibility', r.visibility));
  return r;
end $$;

create or replace function public.add_member_internal(p_room uuid, p_user uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare m public.room_members; r public.rooms;
begin
  select * into r from public.rooms where id = p_room and archived_at is null;
  if r.id is null then raise exception 'room not found'; end if;
  select * into m from public.room_members where room_id = p_room and user_id = p_user;
  if m.user_id is not null then
    if m.banned_at is not null then raise exception 'you cannot join this room'; end if;
    return false;
  end if;
  insert into public.room_members (room_id, user_id) values (p_room, p_user);
  update public.room_invites set accepted_at = now() where room_id = p_room and invitee_id = p_user and accepted_at is null;
  perform public.log_activity(p_room, p_user, 'member_joined', '{}');
  perform public.notify(rm.user_id, p_user, 'friend_joined_room', jsonb_build_object('room_id', p_room, 'room_name', r.name))
     from public.room_members rm
    where rm.room_id = p_room and rm.user_id <> p_user and rm.banned_at is null
      and public.are_friends(rm.user_id, p_user);
  perform public.track(p_user, 'room_joined', jsonb_build_object('room_id', p_room));
  return true;
end $$;

create or replace function public.join_room_by_code(p_code text)
returns public.rooms language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); r public.rooms;
begin
  select * into r from public.rooms where invite_code = lower(trim(p_code)) and archived_at is null;
  if r.id is null then raise exception 'invite link is invalid or expired'; end if;
  perform public.add_member_internal(r.id, uid);
  return r;
end $$;

create or replace function public.join_public_room(p_room uuid)
returns public.rooms language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); r public.rooms;
begin
  select * into r from public.rooms where id = p_room and archived_at is null;
  if r.id is null then raise exception 'room not found'; end if;
  if r.visibility <> 'public' and not exists (
    select 1 from public.room_invites where room_id = p_room and invitee_id = uid
  ) then
    raise exception 'this room is private: you need an invite';
  end if;
  perform public.add_member_internal(r.id, uid);
  return r;
end $$;

-- Room preview for an invite link (works before joining a private room).
create or replace function public.room_preview(p_code text)
returns table (id uuid, name text, description text, theme text, member_count bigint, owner_name text)
language sql stable security definer set search_path = '' as $$
  select r.id, r.name, r.description, r.theme,
         (select count(*) from public.room_members m where m.room_id = r.id and m.banned_at is null),
         coalesce(nullif(p.display_name, ''), p.username::text)
    from public.rooms r join public.profiles p on p.id = r.owner_id
   where r.invite_code = lower(trim(p_code)) and r.archived_at is null
$$;

create or replace function public.leave_room(p_room uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth();
begin
  if public.room_role_of(p_room, uid) = 'owner' then
    raise exception 'owners cannot leave: transfer ownership or archive the room';
  end if;
  delete from public.room_members where room_id = p_room and user_id = uid and banned_at is null;
end $$;

create or replace function public.set_room_favourite(p_room uuid, p_favourite boolean)
returns void language sql security definer set search_path = '' as $$
  update public.room_members set is_favourite = p_favourite
   where room_id = p_room and user_id = auth.uid();
$$;

create or replace function public.invite_to_room(p_room uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); r public.rooms;
begin
  if not public.is_room_member(p_room, uid) then raise exception 'not a member of this room'; end if;
  if not public.are_friends(uid, p_user) then raise exception 'you can only invite friends'; end if;
  select * into r from public.rooms where id = p_room;
  insert into public.room_invites (room_id, inviter_id, invitee_id) values (p_room, uid, p_user)
  on conflict (room_id, invitee_id) do nothing;
  perform public.notify(p_user, uid, 'room_invite', jsonb_build_object('room_id', p_room, 'room_name', r.name, 'code', r.invite_code));
  perform public.track(uid, 'friend_invited', jsonb_build_object('room_id', p_room, 'via', 'in_app'));
end $$;

-- Called by the app after the iOS share sheet completes with the invite link.
create or replace function public.record_invite_shared(p_room uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth();
begin
  if p_room is not null and not public.is_room_member(p_room, uid) then raise exception 'not a member'; end if;
  perform public.track(uid, 'friend_invited', jsonb_build_object('room_id', p_room, 'via', 'link'));
end $$;

create or replace function public.moderate_member(p_room uuid, p_user uuid, p_action text)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); my_role public.room_role; their_role public.room_role;
begin
  my_role := public.room_role_of(p_room, uid);
  select role into their_role from public.room_members where room_id = p_room and user_id = p_user;
  if my_role is null or my_role = 'member' then raise exception 'not allowed'; end if;
  if their_role = 'owner' or (their_role = 'moderator' and my_role <> 'owner') then raise exception 'not allowed'; end if;
  if p_action = 'remove' then
    delete from public.room_members where room_id = p_room and user_id = p_user;
  elsif p_action = 'ban' then
    update public.room_members set banned_at = now() where room_id = p_room and user_id = p_user;
  elsif p_action = 'unban' then
    update public.room_members set banned_at = null where room_id = p_room and user_id = p_user;
  elsif p_action = 'promote' and my_role = 'owner' then
    update public.room_members set role = 'moderator' where room_id = p_room and user_id = p_user;
  elsif p_action = 'demote' and my_role = 'owner' then
    update public.room_members set role = 'member' where room_id = p_room and user_id = p_user;
  else
    raise exception 'unknown action';
  end if;
end $$;

create or replace function public.archive_room(p_room uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth();
begin
  update public.rooms set archived_at = now() where id = p_room and owner_id = uid;
  if not found then raise exception 'only the owner can archive this room'; end if;
  update public.focus_sessions set status = 'cancelled' where room_id = p_room and status in ('active', 'break');
end $$;

-- ================================================================ focus sessions
-- Finalize one participant exactly once: credit focus time, session points,
-- stats, streak, achievements. A session counts when the participant was
-- present for at least half of it (meaningful work, not idle screen time).
create or replace function public.finalize_participant(p_session uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.focus_sessions; fp public.focus_participants; secs integer; counted boolean;
begin
  select * into s from public.focus_sessions where id = p_session;
  select * into fp from public.focus_participants where session_id = p_session and user_id = p_user for update;
  if fp.user_id is null or fp.finalized_at is not null then return; end if;
  if s.status = 'cancelled' then
    update public.focus_participants set finalized_at = now(), focused_seconds = 0 where session_id = p_session and user_id = p_user;
    return;
  end if;
  secs := greatest(0, floor(extract(epoch from (least(s.ends_at, coalesce(fp.left_at, s.ends_at)) - greatest(fp.joined_at, s.starts_at))))::integer);
  counted := secs >= s.duration_seconds / 2;
  update public.focus_participants set finalized_at = now(), focused_seconds = secs
   where session_id = p_session and user_id = p_user;
  update public.profiles
     set total_focus_seconds = total_focus_seconds + secs,
         sessions_completed = sessions_completed + case when counted then 1 else 0 end
   where id = p_user;
  if counted then
    perform public.award_points(p_user, 20, 'session_completed', p_session::text);
    perform public.register_study_day(p_user, s.ends_at);
    perform public.track(p_user, 'focus_session_completed', jsonb_build_object('session_id', p_session, 'seconds', secs, 'room_id', s.room_id));
  end if;
  perform public.check_achievements(p_user);
end $$;

-- Idempotent state machine step. Called by pg_cron and lazily by RPCs, so the
-- room is correct even if cron is late. Never trusts a client clock.
create or replace function public.advance_session(p_session uuid)
returns public.focus_sessions language plpgsql security definer set search_path = '' as $$
declare s public.focus_sessions; pid uuid;
begin
  select * into s from public.focus_sessions where id = p_session for update;
  if s.id is null then return s; end if;
  if s.status = 'active' and s.ends_at <= now() then
    update public.focus_sessions set status = 'break' where id = s.id returning * into s;
    if s.room_id is not null then
      perform public.log_activity(s.room_id, s.created_by, 'session_ended',
        jsonb_build_object('session_id', s.id, 'participants', (select count(*) from public.focus_participants where session_id = s.id)));
      perform public.notify(fp.user_id, null, 'group_session_completed', jsonb_build_object('session_id', s.id, 'room_id', s.room_id))
         from public.focus_participants fp where fp.session_id = s.id;
    end if;
  end if;
  if s.status = 'break' and s.break_ends_at <= now() then
    update public.focus_sessions set status = 'completed', completed_at = now() where id = s.id returning * into s;
  end if;
  if s.status in ('completed', 'cancelled') then
    for pid in select user_id from public.focus_participants where session_id = s.id and finalized_at is null loop
      perform public.finalize_participant(s.id, pid);
    end loop;
  end if;
  return s;
end $$;

create or replace function public.close_due_sessions()
returns integer language plpgsql security definer set search_path = '' as $$
declare sid uuid; n integer := 0;
begin
  for sid in
    select id from public.focus_sessions
     where (status = 'active' and ends_at <= now())
        or (status = 'break' and break_ends_at <= now())
     order by ends_at
     limit 500
  loop
    perform public.advance_session(sid);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.add_participant_internal(p_session uuid, p_user uuid, p_objective text)
returns void language plpgsql security definer set search_path = '' as $$
declare inserted integer; total integer;
begin
  insert into public.focus_participants (session_id, user_id, objective)
  values (p_session, p_user, coalesce(p_objective, ''))
  on conflict (session_id, user_id) do update set left_at = null
  where public.focus_participants.finalized_at is null;
  get diagnostics inserted = row_count;
  if inserted = 1 then
    select count(*) into total from public.focus_participants where user_id = p_user;
    if total = 2 then
      perform public.track(p_user, 'second_session_started', jsonb_build_object('session_id', p_session));
    end if;
  end if;
end $$;

create or replace function public.start_session(
  p_room uuid, p_duration_seconds integer, p_objective text default '', p_break_seconds integer default 300)
returns public.focus_sessions language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); s public.focus_sessions; live uuid; seq integer := 1; r public.rooms;
begin
  if p_duration_seconds not between 60 and 14400 then raise exception 'duration must be 1–240 minutes'; end if;
  if p_room is not null then
    if not public.is_room_member(p_room, uid) then raise exception 'join the room first'; end if;
    select * into r from public.rooms where id = p_room and archived_at is null;
    if r.id is null then raise exception 'room not found'; end if;
    -- settle any session whose time is up before checking for a live one
    for live in select id from public.focus_sessions where room_id = p_room and status in ('active', 'break') loop
      perform public.advance_session(live);
    end loop;
    if exists (select 1 from public.focus_sessions where room_id = p_room and status = 'active') then
      raise exception 'a session is already running in this room';
    end if;
    -- starting from break mode closes the break
    select coalesce(max(sequence_no), 0) + 1 into seq from public.focus_sessions
     where room_id = p_room and created_at > now() - interval '12 hours';
    for live in select id from public.focus_sessions where room_id = p_room and status = 'break' loop
      update public.focus_sessions set status = 'completed', completed_at = now() where id = live;
      perform public.advance_session(live);
    end loop;
  end if;
  insert into public.focus_sessions (room_id, created_by, duration_seconds, break_seconds, starts_at, ends_at, break_ends_at, objective, sequence_no)
  values (p_room, uid, p_duration_seconds, p_break_seconds, now(),
          now() + make_interval(secs => p_duration_seconds),
          now() + make_interval(secs => p_duration_seconds + p_break_seconds),
          coalesce(p_objective, ''), seq)
  returning * into s;
  perform public.add_participant_internal(s.id, uid, '');
  perform public.track(uid, 'focus_session_started', jsonb_build_object('session_id', s.id, 'room_id', p_room, 'duration', p_duration_seconds));
  if p_room is not null then
    perform public.log_activity(p_room, uid, 'session_started', jsonb_build_object('session_id', s.id, 'duration', p_duration_seconds));
    perform public.notify(m.user_id, uid, 'group_session_started', jsonb_build_object('session_id', s.id, 'room_id', p_room, 'room_name', r.name, 'duration', p_duration_seconds))
       from public.room_members m where m.room_id = p_room and m.banned_at is null;
  end if;
  return s;
end $$;

create or replace function public.join_session(p_session uuid, p_objective text default '')
returns public.focus_sessions language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); s public.focus_sessions;
begin
  s := public.advance_session(p_session);
  if s.id is null then raise exception 'session not found'; end if;
  if s.room_id is null then
    if s.created_by <> uid then raise exception 'not your session'; end if;
  elsif not public.is_room_member(s.room_id, uid) then
    raise exception 'join the room first';
  end if;
  if s.status <> 'active' then raise exception 'this session has ended'; end if;
  perform public.add_participant_internal(s.id, uid, p_objective);
  if s.room_id is not null then
    perform public.log_activity(s.room_id, uid, 'joined_session', jsonb_build_object('session_id', s.id));
  end if;
  return s;
end $$;

create or replace function public.leave_session(p_session uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth();
begin
  update public.focus_participants fp set left_at = now()
    from public.focus_sessions s
   where fp.session_id = p_session and fp.user_id = uid and s.id = fp.session_id
     and s.status = 'active' and fp.left_at is null;
end $$;

create or replace function public.set_session_objective(p_session uuid, p_objective text)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth();
begin
  if char_length(coalesce(p_objective, '')) > 140 then raise exception 'objective too long'; end if;
  update public.focus_participants set objective = coalesce(p_objective, '')
   where session_id = p_session and user_id = uid and finalized_at is null;
  if not found then raise exception 'you are not in this session'; end if;
end $$;

create or replace function public.set_phone_away(p_session uuid, p_on boolean, p_mode public.phone_away_mode default 'honor')
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); s public.focus_sessions;
begin
  select * into s from public.focus_sessions where id = p_session;
  if s.status <> 'active' or s.ends_at <= now() then raise exception 'session is not running'; end if;
  update public.focus_participants
     set phone_away_at = case when p_on then now() else null end,
         phone_away_mode = case when p_on then p_mode else null end
   where session_id = p_session and user_id = uid;
  if not found then raise exception 'you are not in this session'; end if;
  if p_on and s.room_id is not null then
    perform public.log_activity(s.room_id, uid, 'phone_away', jsonb_build_object('session_id', s.id));
  end if;
end $$;

-- Report results once, after the focus period. Awards goal/phone points once.
create or replace function public.report_result(p_session uuid, p_completed_goal boolean, p_phone_away_kept boolean default null)
returns public.focus_participants language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); s public.focus_sessions; fp public.focus_participants;
begin
  s := public.advance_session(p_session);
  if s.id is null then raise exception 'session not found'; end if;
  if s.status = 'active' then raise exception 'the session is still running'; end if;
  if s.status = 'cancelled' then raise exception 'the session was cancelled'; end if;
  if now() > s.ends_at + interval '24 hours' then raise exception 'reporting window has closed'; end if;
  select * into fp from public.focus_participants where session_id = p_session and user_id = uid for update;
  if fp.user_id is null then raise exception 'you were not in this session'; end if;
  if fp.reported_at is not null then raise exception 'you already reported this session'; end if;
  update public.focus_participants
     set completed_goal = p_completed_goal,
         phone_away_kept = case when phone_away_at is not null then p_phone_away_kept else null end,
         reported_at = now()
   where session_id = p_session and user_id = uid
  returning * into fp;
  if p_completed_goal then
    perform public.award_points(uid, 30, 'goal_confirmed', p_session::text);
    if s.room_id is not null then
      perform public.log_activity(s.room_id, uid, 'goal_completed', jsonb_build_object('session_id', s.id, 'objective', fp.objective));
    end if;
  end if;
  if fp.phone_away_kept then
    perform public.award_points(uid, 15, 'phone_away_kept', p_session::text);
  end if;
  perform public.finalize_participant(p_session, uid);
  select * into fp from public.focus_participants where session_id = p_session and user_id = uid;
  return fp;
end $$;

create or replace function public.cancel_session(p_session uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); s public.focus_sessions;
begin
  select * into s from public.focus_sessions where id = p_session for update;
  if s.status <> 'active' then raise exception 'session is not running'; end if;
  if s.created_by <> uid and (s.room_id is null or public.room_role_of(s.room_id, uid) not in ('owner', 'moderator')) then
    raise exception 'only the starter or a room moderator can cancel';
  end if;
  update public.focus_sessions set status = 'cancelled', completed_at = now() where id = s.id;
  perform public.advance_session(s.id);
end $$;

-- Single round trip for the room screen. Advances the session first so the
-- returned state is correct even if cron is behind.
create or replace function public.get_room_state(p_room uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare sid uuid; s public.focus_sessions;
begin
  if not public.can_view_room(p_room) then raise exception 'room not found'; end if;
  for sid in select id from public.focus_sessions where room_id = p_room and status in ('active', 'break') loop
    perform public.advance_session(sid);
  end loop;
  select * into s from public.focus_sessions
   where room_id = p_room and status in ('active', 'break')
   order by created_at desc limit 1;
  return jsonb_build_object('server_now', now(), 'session', to_jsonb(s));
end $$;

-- ================================================================ challenges
create or replace function public.challenge_progress(p_challenge uuid, p_user uuid)
returns numeric language plpgsql stable security definer set search_path = '' as $$
declare c public.challenges; v numeric;
begin
  select * into c from public.challenges where id = p_challenge;
  if c.metric = 'focus_minutes' then
    select coalesce(sum(fp.focused_seconds), 0) / 60.0 into v
      from public.focus_participants fp join public.focus_sessions s on s.id = fp.session_id
     where fp.user_id = p_user and fp.finalized_at is not null
       and s.starts_at >= c.starts_at and s.ends_at <= c.deadline;
  elsif c.metric = 'sessions' then
    select count(*) into v
      from public.focus_participants fp join public.focus_sessions s on s.id = fp.session_id
     where fp.user_id = p_user and fp.finalized_at is not null
       and fp.focused_seconds >= s.duration_seconds / 2
       and s.starts_at >= c.starts_at and s.ends_at <= c.deadline;
  elsif c.metric = 'streak_days' then
    select current_streak into v from public.profiles where id = p_user;
  else
    v := null;
  end if;
  return v;
end $$;

create or replace function public.create_challenge(
  p_title text, p_description text, p_category text, p_format public.challenge_format,
  p_metric public.challenge_metric, p_target numeric, p_deadline timestamptz,
  p_reward_points integer, p_verification public.verification_method, p_vote_threshold integer default 2,
  p_room uuid default null, p_invitees uuid[] default '{}', p_starts_at timestamptz default null)
returns public.challenges language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); c public.challenges; cat uuid; invitee uuid;
begin
  select id into cat from public.challenge_categories where slug = p_category and is_active;
  if cat is null then raise exception 'unknown category'; end if;
  if p_room is not null and not public.is_room_member(p_room, uid) then raise exception 'not a member of that room'; end if;
  if p_format = 'head_to_head' and coalesce(array_length(p_invitees, 1), 0) < 1 then
    raise exception 'head-to-head needs at least one opponent';
  end if;
  insert into public.challenges (creator_id, room_id, category_id, title, description, format, metric, target,
                                 starts_at, deadline, reward_points, verification, vote_threshold)
  values (uid, p_room, cat, trim(p_title), coalesce(p_description, ''), p_format, p_metric, p_target,
          coalesce(p_starts_at, now()), p_deadline, p_reward_points, p_verification, coalesce(p_vote_threshold, 2))
  returning * into c;
  insert into public.challenge_participants (challenge_id, user_id, status, responded_at)
  values (c.id, uid, 'accepted', now());
  foreach invitee in array coalesce(p_invitees, '{}') loop
    if invitee = uid then continue; end if;
    if not (public.are_friends(uid, invitee) or (p_room is not null and public.is_room_member(p_room, invitee))) then
      raise exception 'you can only challenge friends or room members';
    end if;
    insert into public.challenge_participants (challenge_id, user_id, status, invited_by)
    values (c.id, invitee, 'invited', uid) on conflict do nothing;
    perform public.notify(invitee, uid, 'challenge_invite', jsonb_build_object('challenge_id', c.id, 'title', c.title));
  end loop;
  if p_room is not null then
    perform public.log_activity(p_room, uid, 'challenge_created', jsonb_build_object('challenge_id', c.id, 'title', c.title));
  end if;
  perform public.track(uid, 'challenge_created', jsonb_build_object('challenge_id', c.id, 'format', c.format));
  return c;
end $$;

create or replace function public.respond_challenge(p_challenge uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); c public.challenges;
begin
  select * into c from public.challenges where id = p_challenge;
  if c.status <> 'open' then raise exception 'challenge is closed'; end if;
  update public.challenge_participants
     set status = case when p_accept then 'accepted'::public.participant_status else 'declined'::public.participant_status end,
         responded_at = now()
   where challenge_id = p_challenge and user_id = uid and status = 'invited';
  if not found then raise exception 'no pending invite'; end if;
  if p_accept then
    perform public.track(uid, 'challenge_accepted', jsonb_build_object('challenge_id', c.id));
    if c.format in ('group', 'head_to_head', 'weekly') then
      perform public.award_points(uid, 10, 'challenge_joined', c.id::text);
    end if;
    perform public.notify(c.creator_id, uid, 'challenge_accepted', jsonb_build_object('challenge_id', c.id, 'title', c.title));
  end if;
end $$;

-- Room members can opt in to room-scoped challenges.
create or replace function public.join_challenge(p_challenge uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); c public.challenges;
begin
  select * into c from public.challenges where id = p_challenge;
  if c.status <> 'open' or c.deadline <= now() then raise exception 'challenge is closed'; end if;
  if c.room_id is null or not public.is_room_member(c.room_id, uid) then raise exception 'not allowed'; end if;
  if c.format in ('individual', 'head_to_head') then raise exception 'this challenge is invite-only'; end if;
  insert into public.challenge_participants (challenge_id, user_id, status, responded_at)
  values (c.id, uid, 'accepted', now())
  on conflict (challenge_id, user_id) do update set status = 'accepted', responded_at = now()
  where public.challenge_participants.status in ('invited', 'declined');
  perform public.award_points(uid, 10, 'challenge_joined', c.id::text);
  perform public.track(uid, 'challenge_accepted', jsonb_build_object('challenge_id', c.id));
end $$;

-- Approve a submission: completes the participant and pays the reward once.
-- Head-to-head: only the first approved participant wins the reward.
create or replace function public.approve_submission_internal(p_submission uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare sub public.challenge_submissions; c public.challenges; already_won boolean;
begin
  update public.challenge_submissions set verdict = 'approved', decided_at = now()
   where id = p_submission and verdict = 'pending' returning * into sub;
  if sub.id is null then return; end if;
  select * into c from public.challenges where id = sub.challenge_id for update;
  select exists (select 1 from public.challenge_participants where challenge_id = c.id and status = 'completed') into already_won;
  update public.challenge_participants set status = 'completed', completed_at = now()
   where challenge_id = c.id and user_id = sub.user_id;
  update public.profiles set challenges_completed = challenges_completed + 1 where id = sub.user_id;
  if c.format <> 'head_to_head' or not already_won then
    perform public.award_points(sub.user_id, c.reward_points, 'challenge_completed', c.id::text);
  end if;
  if c.format = 'head_to_head' and not already_won then
    update public.challenges set status = 'completed' where id = c.id;
    update public.challenge_participants set status = 'failed'
     where challenge_id = c.id and user_id <> sub.user_id and status = 'accepted';
  elsif c.format = 'individual' then
    update public.challenges set status = 'completed' where id = c.id;
  end if;
  perform public.notify(p.user_id, sub.user_id, 'challenge_completed', jsonb_build_object('challenge_id', c.id, 'title', c.title))
     from public.challenge_participants p where p.challenge_id = c.id and p.status in ('accepted', 'completed', 'failed');
  if c.room_id is not null then
    perform public.log_activity(c.room_id, sub.user_id, 'challenge_completed', jsonb_build_object('challenge_id', c.id, 'title', c.title));
  end if;
  perform public.track(sub.user_id, 'challenge_completed', jsonb_build_object('challenge_id', c.id));
  perform public.track(sub.user_id, 'challenge_verified', jsonb_build_object('challenge_id', c.id, 'method', c.verification));
  perform public.check_achievements(sub.user_id);
end $$;

create or replace function public.submit_challenge_proof(p_challenge uuid, p_body text default '', p_image_path text default null)
returns public.challenge_submissions language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); c public.challenges; sub public.challenge_submissions; prog numeric;
begin
  select * into c from public.challenges where id = p_challenge;
  if c.id is null then raise exception 'challenge not found'; end if;
  if c.status <> 'open' then raise exception 'challenge is closed'; end if;
  if now() > c.deadline then raise exception 'the deadline has passed'; end if;
  if not exists (select 1 from public.challenge_participants
                  where challenge_id = c.id and user_id = uid and status = 'accepted') then
    raise exception 'only accepted participants can submit';
  end if;
  if c.verification = 'written' and char_length(trim(coalesce(p_body, ''))) < 3 then raise exception 'write a short description of what you did'; end if;
  if c.verification = 'image' and p_image_path is null then raise exception 'attach a photo'; end if;
  if p_image_path is not null and p_image_path not like c.id::text || '/' || uid::text || '/%' then
    raise exception 'invalid image path';
  end if;
  -- auto-measured metrics are checked by the server, never self-reported
  if c.metric <> 'manual' then
    prog := public.challenge_progress(c.id, uid);
    if prog < c.target then raise exception 'not there yet: % of %', round(prog, 1), c.target; end if;
  end if;
  insert into public.challenge_submissions (challenge_id, user_id, body, image_path)
  values (c.id, uid, coalesce(p_body, ''), p_image_path) returning * into sub;
  if c.verification = 'vote' then
    perform public.notify(p.user_id, uid, 'vote_requested', jsonb_build_object('challenge_id', c.id, 'submission_id', sub.id, 'title', c.title))
       from public.challenge_participants p where p.challenge_id = c.id and p.user_id <> uid and p.status in ('accepted', 'completed', 'failed');
  else
    -- self / written / image: evidence is shown to the group; recorded as the participant's own claim
    perform public.approve_submission_internal(sub.id);
    select * into sub from public.challenge_submissions where id = sub.id;
  end if;
  return sub;
end $$;

-- Eligible voters: the challenge's other accepted/completed participants,
-- plus room members for room-scoped challenges. Never the submitter.
create or replace function public.eligible_voter_count(p_submission uuid)
returns integer language sql stable security definer set search_path = '' as $$
  with sub as (select s.user_id, c.id as cid, c.room_id from public.challenge_submissions s
               join public.challenges c on c.id = s.challenge_id where s.id = p_submission)
  select count(distinct u)::integer from (
    select p.user_id as u from public.challenge_participants p, sub
     where p.challenge_id = sub.cid and p.status in ('accepted', 'completed', 'failed') and p.user_id <> sub.user_id
    union
    select m.user_id from public.room_members m, sub
     where sub.room_id is not null and m.room_id = sub.room_id and m.banned_at is null and m.user_id <> sub.user_id
  ) voters
$$;

create or replace function public.cast_vote(p_submission uuid, p_approve boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); sub public.challenge_submissions; c public.challenges;
        approvals integer; rejections integer; eligible integer; threshold integer;
begin
  select * into sub from public.challenge_submissions where id = p_submission for update;
  if sub.id is null then raise exception 'submission not found'; end if;
  select * into c from public.challenges where id = sub.challenge_id;
  if c.verification <> 'vote' then raise exception 'this challenge is not verified by vote'; end if;
  if sub.verdict <> 'pending' then raise exception 'voting has closed'; end if;
  if sub.user_id = uid then raise exception 'you cannot vote on your own submission'; end if;
  if not (
    exists (select 1 from public.challenge_participants p where p.challenge_id = c.id and p.user_id = uid
            and p.status in ('accepted', 'completed', 'failed'))
    or (c.room_id is not null and public.is_room_member(c.room_id, uid))
  ) then
    raise exception 'you are not eligible to vote on this';
  end if;
  insert into public.challenge_votes (submission_id, voter_id, approve) values (sub.id, uid, p_approve);
  -- unique PK raises unique_violation on a second vote
  select count(*) filter (where approve), count(*) filter (where not approve)
    into approvals, rejections from public.challenge_votes where submission_id = sub.id;
  eligible := public.eligible_voter_count(sub.id);
  threshold := least(c.vote_threshold, greatest(eligible, 1));
  if approvals >= threshold then
    perform public.approve_submission_internal(sub.id);
  elsif eligible - rejections < threshold then
    update public.challenge_submissions set verdict = 'rejected', decided_at = now() where id = sub.id;
    perform public.notify(sub.user_id, null, 'submission_rejected', jsonb_build_object('challenge_id', c.id, 'title', c.title));
  end if;
  select * into sub from public.challenge_submissions where id = sub.id;
  return jsonb_build_object('approvals', approvals, 'rejections', rejections, 'threshold', threshold,
                            'eligible', eligible, 'verdict', sub.verdict);
end $$;

create or replace function public.expire_challenges()
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  update public.challenge_participants p set status = 'failed'
    from public.challenges c
   where c.id = p.challenge_id and c.status = 'open' and c.deadline < now() and p.status = 'accepted';
  update public.challenges set status = 'expired' where status = 'open' and deadline < now();
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.cancel_challenge(p_challenge uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth();
begin
  -- creators can cancel only before anyone has completed it (no result manipulation)
  update public.challenges set status = 'cancelled'
   where id = p_challenge and creator_id = uid and status = 'open'
     and not exists (select 1 from public.challenge_participants where challenge_id = p_challenge and status = 'completed');
  if not found then raise exception 'cannot cancel this challenge'; end if;
end $$;

-- ================================================================ leaderboards
-- Transparent ranking: points earned in the period, then completed sessions,
-- then focus time. Idle time in a room earns nothing.
create or replace function public.leaderboard(p_scope text, p_period text, p_room uuid default null)
returns table (user_id uuid, username text, display_name text, avatar_path text, points bigint,
               focus_seconds bigint, sessions bigint, challenges bigint, streak integer, rank bigint)
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); since timestamptz;
begin
  since := case p_period
    when 'week' then date_trunc('week', now())
    when 'month' then date_trunc('month', now())
    when 'all' then '-infinity'::timestamptz
    else null end;
  if since is null then raise exception 'period must be week, month or all'; end if;
  if p_scope = 'room' and not public.is_room_member(p_room, uid) then raise exception 'not a member of this room'; end if;
  if p_scope not in ('room', 'friends') then raise exception 'scope must be room or friends'; end if;

  return query
  with people as (
    select m.user_id as id from public.room_members m
     where p_scope = 'room' and m.room_id = p_room and m.banned_at is null
    union
    select case when f.requester_id = uid then f.addressee_id else f.requester_id end
      from public.friendships f
     where p_scope = 'friends' and f.status = 'accepted' and uid in (f.requester_id, f.addressee_id)
    union
    select uid where p_scope = 'friends'
  ), pts as (
    select t.user_id, sum(t.amount)::bigint as points,
           count(*) filter (where t.reason = 'challenge_completed') as challenges
      from public.point_transactions t join people on people.id = t.user_id
     where t.created_at >= since group by t.user_id
  ), foc as (
    select fp.user_id, sum(fp.focused_seconds)::bigint as focus_seconds,
           count(*) filter (where fp.focused_seconds >= s.duration_seconds / 2) as sessions
      from public.focus_participants fp
      join public.focus_sessions s on s.id = fp.session_id
      join people on people.id = fp.user_id
     where fp.finalized_at is not null and s.ends_at >= since group by fp.user_id
  )
  select p.id, p.username::text, p.display_name, p.avatar_path,
         coalesce(pts.points, 0), coalesce(foc.focus_seconds, 0), coalesce(foc.sessions, 0),
         coalesce(pts.challenges, 0), p.current_streak,
         rank() over (order by coalesce(pts.points, 0) desc, coalesce(foc.sessions, 0) desc, coalesce(foc.focus_seconds, 0) desc)
    from people join public.profiles p on p.id = people.id
    left join pts on pts.user_id = p.id
    left join foc on foc.user_id = p.id
   order by 10, p.username;
end $$;

-- ================================================================ notifications
create or replace function public.mark_notifications_read(p_ids uuid[] default null)
returns void language sql security definer set search_path = '' as $$
  update public.notifications set read_at = now()
   where user_id = auth.uid() and read_at is null and (p_ids is null or id = any (p_ids));
$$;

-- ================================================================ admin analytics
create or replace function public.admin_analytics(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); result jsonb; cohort integer; retained integer;
begin
  if not exists (select 1 from public.profiles where id = uid and is_admin) then raise exception 'admins only'; end if;
  -- 7-day retention: users created 8–37 days ago who were active on days 1–7 after signup
  select count(*) into cohort from public.profiles where created_at between now() - interval '37 days' and now() - interval '8 days';
  select count(distinct p.id) into retained from public.profiles p
    join public.analytics_events e on e.user_id = p.id
   where p.created_at between now() - interval '37 days' and now() - interval '8 days'
     and e.name <> 'account_created'
     and e.occurred_at between p.created_at + interval '1 day' and p.created_at + interval '8 days';
  select jsonb_build_object(
    'generated_at', now(),
    'dau', (select count(distinct user_id) from public.analytics_events where occurred_at > now() - interval '1 day'),
    'wau', (select count(distinct user_id) from public.analytics_events where occurred_at > now() - interval '7 days'),
    'daily', (select coalesce(jsonb_agg(d order by d.day), '[]') from (
        select date_trunc('day', occurred_at)::date as day, count(distinct user_id) as active,
               count(*) filter (where name = 'focus_session_started') as sessions_started,
               count(*) filter (where name = 'focus_session_completed') as sessions_completed
          from public.analytics_events where occurred_at > now() - make_interval(days => p_days)
         group by 1) d),
    'totals', (select jsonb_object_agg(name, n) from (
        select name, count(*) as n from public.analytics_events
         where occurred_at > now() - make_interval(days => p_days) group by name) t),
    'rooms_created', (select count(*) from public.rooms where created_at > now() - make_interval(days => p_days)),
    'avg_participants_per_room_session', (select round(avg(n), 2) from (
        select count(*) as n from public.focus_participants fp join public.focus_sessions s on s.id = fp.session_id
         where s.room_id is not null and s.created_at > now() - make_interval(days => p_days) group by s.id) x),
    'retention_7d', case when cohort >= 20 then round(retained::numeric / cohort, 3) else null end,
    'retention_cohort_size', cohort
  ) into result;
  return result;
end $$;

-- ================================================================ grants
-- Lock down: internal helpers are not callable by clients. Supabase's default
-- privileges grant EXECUTE to anon/authenticated on every new function, so
-- revoke from all three and re-grant only the public API below.
revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
grant execute on function
  public.server_now(), public.is_room_member(uuid, uuid), public.can_view_room(uuid),
  public.are_friends(uuid, uuid), public.is_challenge_member(uuid, uuid), public.room_role_of(uuid, uuid),
  public.send_friend_request(uuid), public.respond_friend_request(uuid, boolean), public.remove_friend(uuid),
  public.befriend_by_username(text),
  public.create_room(text, text, public.room_visibility, text, text, integer),
  public.join_room_by_code(text), public.join_public_room(uuid), public.room_preview(text),
  public.leave_room(uuid), public.set_room_favourite(uuid, boolean), public.invite_to_room(uuid, uuid),
  public.record_invite_shared(uuid), public.moderate_member(uuid, uuid, text), public.archive_room(uuid),
  public.start_session(uuid, integer, text, integer), public.join_session(uuid, text), public.leave_session(uuid),
  public.set_session_objective(uuid, text), public.set_phone_away(uuid, boolean, public.phone_away_mode),
  public.report_result(uuid, boolean, boolean), public.cancel_session(uuid), public.get_room_state(uuid),
  public.challenge_progress(uuid, uuid),
  public.create_challenge(text, text, text, public.challenge_format, public.challenge_metric, numeric, timestamptz, integer, public.verification_method, integer, uuid, uuid[], timestamptz),
  public.respond_challenge(uuid, boolean), public.join_challenge(uuid),
  public.submit_challenge_proof(uuid, text, text), public.cast_vote(uuid, boolean),
  public.eligible_voter_count(uuid), public.cancel_challenge(uuid),
  public.leaderboard(text, text, uuid), public.mark_notifications_read(uuid[]), public.admin_analytics(integer)
to authenticated;
grant execute on function public.room_preview(text), public.server_now() to anon;
