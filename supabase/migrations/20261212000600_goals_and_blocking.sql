-- Block chosen apps, goals at three levels, and group confirmation of session goals.
-- Design and the reasoning behind every rule: specs/goals-and-blocking.md.
--
-- Rules changed here:
--   * A Screen Time lock records its scope: 'blocklist' (only the apps you chose)
--     or 'allowlist' (everything except the apps you allow). Rooms can require
--     'allowlist' (lock_policy = 'strict'). A Screen Time lock can no longer be
--     switched off through set_phone_away; only emergency unlock ends it early.
--   * Session goals are confirmed by the other people in the session
--     (rooms.goal_confirmation = 'peer', the default). Points: confirmed 30,
--     undisputed after 12 h 15, self-checked 10, disputed 0.
--   * Weekly focus targets for a person and for a room, measured by the server.

-- ---------------------------------------------------------------- columns & tables
alter table public.rooms
  add column lock_policy text not null default 'any' check (lock_policy in ('any', 'strict')),
  add column goal_confirmation text not null default 'peer' check (goal_confirmation in ('peer', 'self')),
  add column weekly_goal_minutes integer check (weekly_goal_minutes is null or weekly_goal_minutes between 60 and 10080);
grant update (lock_policy, goal_confirmation, weekly_goal_minutes) on public.rooms to authenticated;

alter table public.profiles
  add column weekly_goal_minutes integer check (weekly_goal_minutes is null or weekly_goal_minutes between 60 and 10080);
grant update (weekly_goal_minutes) on public.profiles to authenticated;

alter table public.focus_participants
  add column lock_scope text check (lock_scope in ('blocklist', 'allowlist')),
  add column lock_blocked_count integer check (lock_blocked_count is null or lock_blocked_count >= 0),
  add column goal_status text check (goal_status in ('self', 'pending', 'confirmed', 'disputed', 'unverified')),
  add column goal_resolved_at timestamptz;
create index focus_participants_pending_goal_idx on public.focus_participants (session_id) where goal_status = 'pending';

-- One vote per person per claim. Only people from the same session may vote (enforced by confirm_goal).
create table public.goal_confirmations (
  session_id uuid not null,
  user_id uuid not null,
  voter_id uuid not null references public.profiles (id) on delete cascade,
  approve boolean not null,
  created_at timestamptz not null default now(),
  primary key (session_id, user_id, voter_id),
  foreign key (session_id, user_id) references public.focus_participants (session_id, user_id) on delete cascade,
  check (voter_id <> user_id)
);
create index goal_confirmations_voter_idx on public.goal_confirmations (voter_id);
alter table public.goal_confirmations enable row level security;
create policy "goal_confirmations: session participants" on public.goal_confirmations
  for select to authenticated
  using (exists (select 1 from public.focus_participants me
                  where me.session_id = goal_confirmations.session_id and me.user_id = (select auth.uid())));
grant select on public.goal_confirmations to authenticated;
alter publication supabase_realtime add table public.goal_confirmations;

-- ---------------------------------------------------------------- helpers
-- Monday 00:00 in the given timezone.
create or replace function public.week_start(p_tz text)
returns timestamptz language sql stable set search_path = '' as $$
  select date_trunc('week', now() at time zone coalesce(nullif(p_tz, ''), 'UTC')) at time zone coalesce(nullif(p_tz, ''), 'UTC')
$$;

-- Confirmations needed: half of the others (rounded up), at least 1, at most 3.
-- Mirrored in app/src/core/goals.ts (goalThreshold).
create or replace function public.goal_threshold(p_others integer)
returns integer language sql immutable set search_path = '' as $$
  select least(3, greatest(1, ceil(greatest(p_others, 0) / 2.0)::integer))
$$;

-- ---------------------------------------------------------------- phone away with scope
drop function public.set_phone_away(uuid, boolean, public.phone_away_mode);
create function public.set_phone_away(
  p_session uuid, p_on boolean, p_mode public.phone_away_mode default 'honor',
  p_scope text default null, p_blocked integer default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); s public.focus_sessions; fp public.focus_participants; pol text;
begin
  select * into s from public.focus_sessions where id = p_session;
  if s.id is null or s.status <> 'active' or s.ends_at <= now() then raise exception 'session is not running'; end if;
  select * into fp from public.focus_participants where session_id = p_session and user_id = uid for update;
  if fp.user_id is null then raise exception 'you are not in this session'; end if;
  -- a running lock ends only through emergency unlock (report_lock_broken), which the room sees
  if fp.phone_away_mode = 'screen_time' and fp.phone_away_at is not null and fp.lock_broken_at is null then
    raise exception 'your apps are locked; use emergency unlock to end it early';
  end if;
  if p_on and p_mode = 'screen_time' then
    if p_scope is null or p_scope not in ('blocklist', 'allowlist') then raise exception 'lock scope is required'; end if;
    if p_scope = 'blocklist' and coalesce(p_blocked, 0) < 1 then raise exception 'pick at least one app to block'; end if;
    if s.room_id is not null then
      select lock_policy into pol from public.rooms where id = s.room_id;
      if pol = 'strict' and p_scope <> 'allowlist' then raise exception 'this room requires a strict lock'; end if;
    end if;
  end if;
  update public.focus_participants
     set phone_away_at = case when p_on then now() end,
         phone_away_mode = case when p_on then p_mode end,
         lock_scope = case when p_on and p_mode = 'screen_time' then p_scope end,
         lock_blocked_count = case when p_on and p_mode = 'screen_time' and p_scope = 'blocklist' then p_blocked end
         -- lock_broken_at is never cleared: re-locking after an emergency unlock earns nothing
   where session_id = p_session and user_id = uid;
  if p_on and s.room_id is not null then
    perform public.log_activity(s.room_id, uid, 'phone_away', jsonb_build_object(
      'session_id', s.id, 'mode', p_mode,
      'scope', case when p_mode = 'screen_time' then p_scope end,
      'blocked', case when p_mode = 'screen_time' and p_scope = 'blocklist' then p_blocked end));
  end if;
end $$;

-- ---------------------------------------------------------------- session goals
create or replace function public.resolve_goal(p_session uuid, p_user uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.focus_sessions; fp public.focus_participants; r public.rooms;
begin
  if p_status not in ('confirmed', 'disputed', 'unverified') then raise exception 'bad status'; end if;
  update public.focus_participants
     set goal_status = p_status, goal_resolved_at = now(),
         completed_goal = case when p_status = 'disputed' then false else completed_goal end
   where session_id = p_session and user_id = p_user and goal_status = 'pending'
  returning * into fp;
  if fp.user_id is null then return; end if;
  select * into s from public.focus_sessions where id = p_session;
  select * into r from public.rooms where id = s.room_id;
  if p_status = 'confirmed' then
    perform public.award_points(p_user, 30, 'goal_confirmed', p_session::text);
  elsif p_status = 'unverified' then
    perform public.award_points(p_user, 15, 'goal_unverified', p_session::text);
  end if;
  if p_status in ('confirmed', 'unverified') and s.room_id is not null then
    perform public.log_activity(s.room_id, p_user, 'goal_completed',
      jsonb_build_object('session_id', s.id, 'objective', fp.objective, 'status', p_status));
  end if;
  perform public.notify(p_user, null, case when p_status = 'disputed' then 'goal_disputed' else 'goal_confirmed' end,
    jsonb_build_object('session_id', s.id, 'room_id', s.room_id, 'room_name', r.name, 'objective', fp.objective, 'status', p_status));
end $$;

-- Check-in at the break. "Yes" in a room with others present (and goal_confirmation
-- = 'peer') opens a claim for them to confirm; otherwise it is a self-check.
create or replace function public.report_result(p_session uuid, p_completed_goal boolean, p_phone_away_kept boolean default null)
returns public.focus_participants language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); s public.focus_sessions; fp public.focus_participants; r public.rooms;
        others integer; peer boolean;
begin
  s := public.advance_session(p_session);
  if s.id is null then raise exception 'session not found'; end if;
  if s.status = 'active' then raise exception 'the session is still running'; end if;
  if s.status = 'cancelled' then raise exception 'the session was cancelled'; end if;
  if now() > s.ends_at + interval '24 hours' then raise exception 'reporting window has closed'; end if;
  select * into fp from public.focus_participants where session_id = p_session and user_id = uid for update;
  if fp.user_id is null then raise exception 'you were not in this session'; end if;
  if fp.reported_at is not null then raise exception 'you already reported this session'; end if;
  if s.room_id is not null then select * into r from public.rooms where id = s.room_id; end if;
  select count(*) into others from public.focus_participants where session_id = p_session and user_id <> uid;
  -- peers can only confirm while the confirmation window (12 h) is open
  peer := p_completed_goal and s.room_id is not null and others > 0 and r.goal_confirmation = 'peer'
          and now() < s.ends_at + interval '12 hours';
  update public.focus_participants
     set completed_goal = p_completed_goal, reported_at = now(),
         goal_status = case when not p_completed_goal then null when peer then 'pending' else 'self' end,
         goal_resolved_at = case when p_completed_goal and not peer then now() end
   where session_id = p_session and user_id = uid
  returning * into fp;
  if fp.goal_status = 'self' then
    perform public.award_points(uid, 10, 'goal_self', p_session::text);
    if s.room_id is not null then
      perform public.log_activity(s.room_id, uid, 'goal_completed',
        jsonb_build_object('session_id', s.id, 'objective', fp.objective, 'status', 'self'));
    end if;
  elsif fp.goal_status = 'pending' then
    perform public.log_activity(s.room_id, uid, 'goal_claimed', jsonb_build_object('session_id', s.id, 'objective', fp.objective));
    perform public.notify(o.user_id, uid, 'goal_confirm_requested', jsonb_build_object(
        'session_id', s.id, 'room_id', s.room_id, 'room_name', r.name, 'subject_id', uid, 'objective', fp.objective))
       from public.focus_participants o where o.session_id = p_session and o.user_id <> uid;
  end if;
  perform public.finalize_participant(p_session, uid);
  select * into fp from public.focus_participants where session_id = p_session and user_id = uid;
  return fp;
end $$;

create or replace function public.confirm_goal(p_session uuid, p_user uuid, p_approve boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); s public.focus_sessions; fp public.focus_participants;
        approvals integer; rejections integer; others integer; threshold integer; outcome text;
begin
  if p_user = uid then raise exception 'you cannot confirm your own goal'; end if;
  select * into s from public.focus_sessions where id = p_session;
  if s.id is null then raise exception 'session not found'; end if;
  if not exists (select 1 from public.focus_participants where session_id = p_session and user_id = uid) then
    raise exception 'only people in this session can confirm goals';
  end if;
  select * into fp from public.focus_participants where session_id = p_session and user_id = p_user for update;
  if fp.user_id is null or fp.goal_status is distinct from 'pending' then raise exception 'there is nothing to confirm'; end if;
  if now() >= s.ends_at + interval '12 hours' then raise exception 'confirmation has closed'; end if;
  insert into public.goal_confirmations (session_id, user_id, voter_id, approve) values (p_session, p_user, uid, p_approve);
  select count(*) filter (where approve), count(*) filter (where not approve)
    into approvals, rejections
    from public.goal_confirmations where session_id = p_session and user_id = p_user;
  select count(*) into others from public.focus_participants where session_id = p_session and user_id <> p_user;
  threshold := public.goal_threshold(others);
  if approvals >= threshold then
    perform public.resolve_goal(p_session, p_user, 'confirmed');
  elsif rejections >= threshold then
    perform public.resolve_goal(p_session, p_user, 'disputed');
  end if;
  select goal_status into outcome from public.focus_participants where session_id = p_session and user_id = p_user;
  return jsonb_build_object('approvals', approvals, 'rejections', rejections, 'threshold', threshold, 'status', outcome);
end $$;

-- Claims nobody decided within 12 hours: majority wins, a tie (or no votes) is 'unverified'.
create or replace function public.resolve_stale_goal_claims()
returns integer language plpgsql security definer set search_path = '' as $$
declare rec record; n integer := 0; a integer; rj integer;
begin
  for rec in
    select fp.session_id, fp.user_id
      from public.focus_participants fp join public.focus_sessions s on s.id = fp.session_id
     where fp.goal_status = 'pending' and s.ends_at + interval '12 hours' <= now()
     limit 500
  loop
    select count(*) filter (where approve), count(*) filter (where not approve) into a, rj
      from public.goal_confirmations where session_id = rec.session_id and user_id = rec.user_id;
    perform public.resolve_goal(rec.session_id, rec.user_id,
      case when a > rj then 'confirmed' when rj > a then 'disputed' else 'unverified' end);
    n := n + 1;
  end loop;
  return n;
end $$;

select cron.schedule('rally-resolve-goal-claims', '*/10 * * * *', $$select public.resolve_stale_goal_claims()$$);

-- ---------------------------------------------------------------- weekly targets
-- Without p_room: your week. With p_room: the room's week (owner's timezone, so
-- every member sees the same window) with each member's share.
create or replace function public.weekly_progress(p_room uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); ws timestamptz; r public.rooms; res jsonb;
begin
  if p_room is null then
    ws := public.week_start((select timezone from public.profiles where id = uid));
    with w as (
      select fp.focused_seconds, fp.phone_away_kept, fp.goal_status, s.duration_seconds
        from public.focus_participants fp join public.focus_sessions s on s.id = fp.session_id
       where fp.user_id = uid and fp.finalized_at is not null and s.starts_at >= ws
    )
    select jsonb_build_object(
      'week_start', ws,
      'target_minutes', (select weekly_goal_minutes from public.profiles where id = uid),
      'minutes', coalesce(sum(focused_seconds), 0)::bigint / 60,
      'sessions', count(*) filter (where focused_seconds >= duration_seconds / 2),
      'locked_sessions', count(*) filter (where phone_away_kept),
      'goals_done', count(*) filter (where goal_status in ('confirmed', 'self', 'unverified')),
      'goals_confirmed', count(*) filter (where goal_status = 'confirmed'))
      into res from w;
    return res;
  end if;

  if not public.is_room_member(p_room, uid) then raise exception 'room not found'; end if;
  select * into r from public.rooms where id = p_room;
  ws := public.week_start((select timezone from public.profiles where id = r.owner_id));
  with w as (
    select fp.user_id, fp.focused_seconds
      from public.focus_participants fp join public.focus_sessions s on s.id = fp.session_id
     where s.room_id = p_room and fp.finalized_at is not null and s.starts_at >= ws
  ), per as (
    select user_id, sum(focused_seconds)::bigint / 60 as minutes from w group by user_id
  )
  select jsonb_build_object(
    'week_start', ws,
    'target_minutes', r.weekly_goal_minutes,
    'minutes', coalesce((select sum(focused_seconds) from w), 0)::bigint / 60,
    'members', coalesce((select jsonb_agg(jsonb_build_object('user_id', user_id, 'minutes', minutes) order by minutes desc) from per), '[]'::jsonb))
    into res;
  return res;
end $$;

-- ---------------------------------------------------------------- friends
-- Each friend with live status and this week's minutes. A private room's name
-- (and id) is shown only to people who are members of it too.
create or replace function public.friends_overview()
returns table (
  user_id uuid, username text, display_name text, avatar_path text, current_streak integer,
  week_minutes integer, studying boolean, session_ends_at timestamptz, room_id uuid, room_name text)
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := public.require_auth();
begin
  return query
  with f as (
    select case when fr.requester_id = uid then fr.addressee_id else fr.requester_id end as fid
      from public.friendships fr
     where fr.status = 'accepted' and (fr.requester_id = uid or fr.addressee_id = uid)
  )
  select p.id, p.username::text, p.display_name, p.avatar_path, p.current_streak,
         coalesce((select (sum(fp.focused_seconds) / 60)::integer
                     from public.focus_participants fp join public.focus_sessions s on s.id = fp.session_id
                    where fp.user_id = p.id and fp.finalized_at is not null
                      and s.starts_at >= public.week_start(p.timezone)), 0),
         live.session_id is not null,
         live.ends_at,
         case when live.visible then live.room_id end,
         case when live.visible then live.room_name end
    from f join public.profiles p on p.id = f.fid
    left join lateral (
      select s.id as session_id, s.ends_at, s.room_id, rm.name as room_name,
             (rm.id is not null and (rm.visibility = 'public' or public.is_room_member(rm.id, uid))) as visible
        from public.focus_participants fp
        join public.focus_sessions s on s.id = fp.session_id
        left join public.rooms rm on rm.id = s.room_id and rm.archived_at is null
       where fp.user_id = p.id and fp.left_at is null and s.status = 'active' and s.ends_at > now()
       order by s.starts_at desc
       limit 1
    ) live on true
   order by (live.session_id is not null) desc, lower(coalesce(nullif(p.display_name, ''), p.username::text));
end $$;

-- ---------------------------------------------------------------- grants
grant execute on function
  public.set_phone_away(uuid, boolean, public.phone_away_mode, text, integer),
  public.confirm_goal(uuid, uuid, boolean),
  public.weekly_progress(uuid),
  public.friends_overview()
to authenticated;

-- ---------------------------------------------------------------- claims waiting on you
-- Open claims you can still vote on: you were in the same session, it isn't your
-- own, you haven't voted, and the 12-hour window is open. p_room narrows to one room.
create or replace function public.pending_goal_claims(p_room uuid default null)
returns table (session_id uuid, user_id uuid, username text, display_name text, avatar_path text,
               objective text, room_id uuid, room_name text, closes_at timestamptz, approvals integer, needed integer)
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := public.require_auth();
begin
  return query
  select fp.session_id, fp.user_id, p.username::text, p.display_name, p.avatar_path, fp.objective,
         s.room_id, r.name, s.ends_at + interval '12 hours',
         (select count(*)::integer from public.goal_confirmations g where g.session_id = fp.session_id and g.user_id = fp.user_id and g.approve),
         public.goal_threshold((select count(*)::integer from public.focus_participants o where o.session_id = fp.session_id and o.user_id <> fp.user_id))
    from public.focus_participants fp
    join public.focus_sessions s on s.id = fp.session_id
    join public.profiles p on p.id = fp.user_id
    left join public.rooms r on r.id = s.room_id
   where fp.goal_status = 'pending'
     and fp.user_id <> uid
     and now() < s.ends_at + interval '12 hours'
     and (p_room is null or s.room_id = p_room)
     and exists (select 1 from public.focus_participants me where me.session_id = fp.session_id and me.user_id = uid)
     and not exists (select 1 from public.goal_confirmations g where g.session_id = fp.session_id and g.user_id = fp.user_id and g.voter_id = uid)
   order by s.ends_at desc, fp.reported_at;
end $$;
grant execute on function public.pending_goal_claims(uuid) to authenticated;
