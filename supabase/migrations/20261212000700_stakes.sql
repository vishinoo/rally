-- Points at stake: winners gain the stake, everyone else loses it. Automatic settlement,
-- daily and counted challenges, a win/loss record, starter points. Design: specs/stakes.md.
-- No money anywhere: points are virtual and can't be bought or withdrawn.

-- New metric values are only referenced inside plpgsql bodies (checked at run time), never
-- in this transaction, so adding them here is safe.
alter type public.challenge_metric add value if not exists 'daily_minutes';
alter type public.challenge_metric add value if not exists 'count';

-- ---------------------------------------------------------------- columns & tables
alter table public.challenges
  add column at_stake boolean not null default false,
  add column unit text check (unit is null or char_length(unit) between 1 and 20),
  add column settled_at timestamptz;
alter table public.challenge_participants add column points_delta integer;
alter table public.profiles add column challenges_failed integer not null default 0;

-- Progress entries for counted challenges ("read 100 pages": 20, 35, 45).
create table public.challenge_logs (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount numeric not null check (amount > 0 and amount <= 100000),
  note text not null default '' check (char_length(note) <= 280),
  created_at timestamptz not null default now()
);
create index challenge_logs_challenge_user_idx on public.challenge_logs (challenge_id, user_id);
create index challenge_logs_user_idx on public.challenge_logs (user_id);
alter table public.challenge_logs enable row level security;
create policy "challenge_logs: members" on public.challenge_logs
  for select to authenticated using (public.is_challenge_member(challenge_id));
grant select on public.challenge_logs to authenticated;
alter publication supabase_realtime add table public.challenge_logs;

insert into public.challenge_categories (slug, name, domain) values
  ('lectures', 'Lectures', 'study'),
  ('workouts', 'Workouts', 'fitness'),
  ('steps', 'Steps', 'fitness'),
  ('habits', 'Habits', 'lifestyle'),
  ('sleep', 'Sleep', 'lifestyle'),
  ('languages', 'Languages', 'growth'),
  ('skills', 'New skills', 'growth'),
  ('social', 'Showing up', 'social')
on conflict (slug) do nothing;

-- ---------------------------------------------------------------- starter points
create or replace function public.grant_starter_points()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.award_points(new.id, 100, 'starter', 'starter');
  return new;
end $$;
create trigger profiles_starter_points after insert on public.profiles
  for each row execute function public.grant_starter_points();
select public.award_points(id, 100, 'starter', 'starter') from public.profiles;

-- ---------------------------------------------------------------- balance
-- Balance minus stakes of open challenges you've accepted.
create or replace function public.available_points(p_user uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select greatest(0, p.total_points - coalesce((
    select sum(c.reward_points) from public.challenge_participants cp
      join public.challenges c on c.id = cp.challenge_id
     where cp.user_id = p_user and cp.status = 'accepted' and c.status = 'open' and c.at_stake), 0))::integer
    from public.profiles p where p.id = p_user
$$;

create or replace function public.require_stake(p_user uuid, p_challenge uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.challenges; avail integer;
begin
  select * into c from public.challenges where id = p_challenge;
  if not c.at_stake or c.reward_points = 0 then return; end if;
  avail := public.available_points(p_user);
  if avail < c.reward_points then
    raise exception 'you have % points free; this challenge needs %', avail, c.reward_points;
  end if;
end $$;

-- Your points at a glance.
create or replace function public.points_summary()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); p public.profiles;
begin
  select * into p from public.profiles where id = uid;
  return jsonb_build_object(
    'total', p.total_points,
    'available', public.available_points(uid),
    'at_stake', p.total_points - public.available_points(uid),
    'won', p.challenges_completed,
    'lost', p.challenges_failed);
end $$;

-- ---------------------------------------------------------------- progress
create or replace function public.challenge_required_days(p_challenge uuid, p_user uuid)
returns integer language plpgsql stable security definer set search_path = '' as $$
declare c public.challenges; tz text;
begin
  select * into c from public.challenges where id = p_challenge;
  select coalesce(nullif(timezone, ''), 'UTC') into tz from public.profiles where id = p_user;
  return greatest(1, ((c.deadline - interval '1 second') at time zone tz)::date - (c.starts_at at time zone tz)::date + 1);
end $$;

create or replace function public.challenge_progress(p_challenge uuid, p_user uuid)
returns numeric language plpgsql stable security definer set search_path = '' as $$
declare c public.challenges; v numeric; tz text;
begin
  select * into c from public.challenges where id = p_challenge;
  if c.metric::text = 'focus_minutes' then
    select coalesce(sum(fp.focused_seconds), 0) / 60.0 into v
      from public.focus_participants fp join public.focus_sessions s on s.id = fp.session_id
     where fp.user_id = p_user and fp.finalized_at is not null
       and s.starts_at >= c.starts_at and s.ends_at <= c.deadline;
  elsif c.metric::text = 'sessions' then
    select count(*) into v
      from public.focus_participants fp join public.focus_sessions s on s.id = fp.session_id
     where fp.user_id = p_user and fp.finalized_at is not null
       and fp.focused_seconds >= s.duration_seconds / 2
       and s.starts_at >= c.starts_at and s.ends_at <= c.deadline;
  elsif c.metric::text = 'streak_days' then
    select current_streak into v from public.profiles where id = p_user;
  elsif c.metric::text = 'daily_minutes' then
    -- days (local to the participant) with at least `target` focus minutes
    select coalesce(nullif(timezone, ''), 'UTC') into tz from public.profiles where id = p_user;
    select count(*) into v from (
      select (s.starts_at at time zone tz)::date as d
        from public.focus_participants fp join public.focus_sessions s on s.id = fp.session_id
       where fp.user_id = p_user and fp.finalized_at is not null
         and s.starts_at >= c.starts_at and s.starts_at < c.deadline
       group by 1
      having sum(fp.focused_seconds) >= c.target * 60
    ) days;
  elsif c.metric::text = 'count' then
    select coalesce(sum(amount), 0) into v from public.challenge_logs where challenge_id = c.id and user_id = p_user;
  else
    v := null;
  end if;
  return v;
end $$;

-- Measured goal reached? (proof challenges succeed only through an approved submission)
create or replace function public.challenge_measured_success(p_challenge uuid, p_user uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare c public.challenges; prog numeric;
begin
  select * into c from public.challenges where id = p_challenge;
  prog := public.challenge_progress(p_challenge, p_user);
  if c.metric::text = 'daily_minutes' then return prog >= public.challenge_required_days(p_challenge, p_user); end if;
  if c.metric::text in ('focus_minutes', 'sessions', 'streak_days') then return prog >= c.target; end if;
  return false;
end $$;

-- ---------------------------------------------------------------- settlement
create or replace function public.settle_loss(p_challenge uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.challenges; bal integer; amt integer := 0;
begin
  select * into c from public.challenges where id = p_challenge;
  update public.challenge_participants set status = 'failed' where challenge_id = p_challenge and user_id = p_user and status = 'accepted';
  if not found then return; end if;
  update public.profiles set challenges_failed = challenges_failed + 1 where id = p_user returning total_points into bal;
  if c.at_stake and c.reward_points > 0 then
    amt := least(c.reward_points, greatest(bal, 0));
    if amt > 0 and not public.award_points(p_user, -amt, 'challenge_lost', c.id::text) then amt := 0; end if;
  end if;
  update public.challenge_participants set points_delta = -amt where challenge_id = p_challenge and user_id = p_user;
  perform public.notify(p_user, null, 'challenge_lost', jsonb_build_object('challenge_id', c.id, 'title', c.title, 'points', amt));
end $$;

create or replace function public.settle_win(p_challenge uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.challenges; already_won boolean; delta integer := 0; other uuid;
begin
  select * into c from public.challenges where id = p_challenge for update;
  update public.challenge_participants set status = 'completed', completed_at = now()
   where challenge_id = p_challenge and user_id = p_user and status = 'accepted';
  if not found then return; end if;
  select exists (select 1 from public.challenge_participants
                  where challenge_id = c.id and status = 'completed' and user_id <> p_user) into already_won;
  update public.profiles set challenges_completed = challenges_completed + 1 where id = p_user;
  if c.format <> 'head_to_head' or not already_won then
    if public.award_points(p_user, c.reward_points, 'challenge_completed', c.id::text) then delta := c.reward_points; end if;
  end if;
  update public.challenge_participants set points_delta = delta where challenge_id = c.id and user_id = p_user;
  if c.format = 'head_to_head' and not already_won then
    -- first to finish wins: everyone still going loses their stake now
    update public.challenges set status = 'completed', settled_at = now() where id = c.id;
    for other in select user_id from public.challenge_participants where challenge_id = c.id and status = 'accepted' loop
      perform public.settle_loss(c.id, other);
    end loop;
  elsif c.format = 'individual' and not exists (
    select 1 from public.challenge_participants where challenge_id = c.id and status = 'accepted') then
    update public.challenges set status = 'completed', settled_at = now() where id = c.id;
  end if;
  perform public.notify(p.user_id, p_user, 'challenge_completed', jsonb_build_object('challenge_id', c.id, 'title', c.title, 'points', delta))
     from public.challenge_participants p where p.challenge_id = c.id and p.status in ('accepted', 'completed', 'failed');
  if c.room_id is not null then
    perform public.log_activity(c.room_id, p_user, 'challenge_completed', jsonb_build_object('challenge_id', c.id, 'title', c.title));
  end if;
  perform public.track(p_user, 'challenge_completed', jsonb_build_object('challenge_id', c.id));
  perform public.check_achievements(p_user);
end $$;

-- Approving proof now settles through settle_win (stake, head-to-head, record).
create or replace function public.approve_submission_internal(p_submission uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare sub public.challenge_submissions; c public.challenges;
begin
  update public.challenge_submissions set verdict = 'approved', decided_at = now()
   where id = p_submission and verdict = 'pending' returning * into sub;
  if sub.id is null then return; end if;
  select * into c from public.challenges where id = sub.challenge_id;
  perform public.settle_win(sub.challenge_id, sub.user_id);
  perform public.track(sub.user_id, 'challenge_verified', jsonb_build_object('challenge_id', c.id, 'method', c.verification));
end $$;

-- Measured goals (except daily, which needs every day) win as soon as they're reached.
create or replace function public.auto_complete_measured(p_challenge uuid default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare c public.challenges; p uuid; n integer := 0;
begin
  for c in select * from public.challenges
            where status = 'open' and metric::text in ('focus_minutes', 'sessions', 'streak_days')
              and (p_challenge is null or id = p_challenge)
            order by created_at limit 500 loop
    for p in select user_id from public.challenge_participants where challenge_id = c.id and status = 'accepted' order by responded_at loop
      if public.challenge_measured_success(c.id, p) then
        perform public.settle_win(c.id, p);
        n := n + 1;
      end if;
    end loop;
  end loop;
  return n;
end $$;

-- Settle one challenge whose deadline has passed. Returns true once it's closed.
create or replace function public.settle_challenge(p_challenge uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare c public.challenges; p uuid; measured boolean; grace boolean; sub public.challenge_submissions; a integer; r integer;
begin
  select * into c from public.challenges where id = p_challenge;
  if c.id is null or c.status <> 'open' or c.deadline > now() then return false; end if;
  measured := c.metric::text in ('focus_minutes', 'sessions', 'streak_days', 'daily_minutes');
  grace := now() < c.deadline + interval '48 hours';
  for p in select user_id from public.challenge_participants where challenge_id = c.id and status = 'accepted' order by responded_at loop
    if measured then
      if public.challenge_measured_success(c.id, p) then perform public.settle_win(c.id, p);
      else perform public.settle_loss(c.id, p); end if;
    else
      select * into sub from public.challenge_submissions
       where challenge_id = c.id and user_id = p and verdict = 'pending' order by created_at desc limit 1;
      if sub.id is not null then
        if grace then continue; end if;
        select count(*) filter (where approve), count(*) filter (where not approve) into a, r
          from public.challenge_votes where submission_id = sub.id;
        if a > r then
          perform public.approve_submission_internal(sub.id);
          continue;
        end if;
        update public.challenge_submissions set verdict = 'rejected', decided_at = now() where id = sub.id;
      end if;
      perform public.settle_loss(c.id, p);
    end if;
  end loop;
  if exists (select 1 from public.challenge_participants where challenge_id = c.id and status = 'accepted') then
    return false;
  end if;
  update public.challenges
     set status = case when exists (select 1 from public.challenge_participants where challenge_id = c.id and status = 'completed')
                       then 'completed'::public.challenge_status else 'expired'::public.challenge_status end,
         settled_at = now()
   where id = c.id and status = 'open';
  return true;
end $$;

-- Cron entry point (name kept from the first version).
create or replace function public.expire_challenges()
returns integer language plpgsql security definer set search_path = '' as $$
declare cid uuid; n integer := 0;
begin
  perform public.auto_complete_measured(null);
  for cid in select id from public.challenges where status = 'open' and deadline <= now() order by deadline limit 200 loop
    if public.settle_challenge(cid) then n := n + 1; end if;
  end loop;
  return n;
end $$;

select cron.unschedule('rally-expire-challenges');
select cron.schedule('rally-settle-challenges', '*/5 * * * *', $$select public.expire_challenges()$$);

-- Called by the app when a challenge is opened, so results never wait for cron.
create or replace function public.refresh_challenge(p_challenge uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth();
begin
  if not public.is_challenge_member(p_challenge, uid) then raise exception 'challenge not found'; end if;
  perform public.auto_complete_measured(p_challenge);
  perform public.settle_challenge(p_challenge);
end $$;

-- Everyone's progress, for the challenge screen.
create or replace function public.challenge_board(p_challenge uuid)
returns table (user_id uuid, status public.participant_status, progress numeric, required numeric, points_delta integer)
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); c public.challenges;
begin
  if not public.is_challenge_member(p_challenge, uid) then raise exception 'challenge not found'; end if;
  select * into c from public.challenges where id = p_challenge;
  return query
  select cp.user_id, cp.status, public.challenge_progress(c.id, cp.user_id),
         case when c.metric::text = 'daily_minutes' then public.challenge_required_days(c.id, cp.user_id)::numeric else c.target end,
         cp.points_delta
    from public.challenge_participants cp
   where cp.challenge_id = c.id and cp.status <> 'declined'
   order by public.challenge_progress(c.id, cp.user_id) desc nulls last;
end $$;

-- Log progress on a counted challenge.
create or replace function public.log_challenge_progress(p_challenge uuid, p_amount numeric, p_note text default '')
returns numeric language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); c public.challenges;
begin
  select * into c from public.challenges where id = p_challenge;
  if c.id is null then raise exception 'challenge not found'; end if;
  if c.metric::text <> 'count' then raise exception 'this challenge is measured automatically'; end if;
  if c.status <> 'open' or now() > c.deadline then raise exception 'challenge is closed'; end if;
  if not exists (select 1 from public.challenge_participants where challenge_id = c.id and user_id = uid and status = 'accepted') then
    raise exception 'only accepted participants can log progress';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'log a positive amount'; end if;
  insert into public.challenge_logs (challenge_id, user_id, amount, note) values (c.id, uid, p_amount, coalesce(p_note, ''));
  return public.challenge_progress(c.id, uid);
end $$;

-- ---------------------------------------------------------------- create / accept / join with stakes
drop function public.create_challenge(text, text, text, public.challenge_format, public.challenge_metric, numeric, timestamptz,
  integer, public.verification_method, integer, uuid, uuid[], timestamptz);
create function public.create_challenge(
  p_title text, p_description text, p_category text, p_format public.challenge_format,
  p_metric public.challenge_metric, p_target numeric, p_deadline timestamptz,
  p_reward_points integer, p_verification public.verification_method, p_vote_threshold integer default 2,
  p_room uuid default null, p_invitees uuid[] default '{}', p_starts_at timestamptz default null,
  p_at_stake boolean default true, p_unit text default null)
returns public.challenges language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); c public.challenges; cat uuid; invitee uuid; verification public.verification_method;
begin
  select id into cat from public.challenge_categories where slug = p_category and is_active;
  if cat is null then raise exception 'unknown category'; end if;
  if p_room is not null and not public.is_room_member(p_room, uid) then raise exception 'not a member of that room'; end if;
  if p_format = 'head_to_head' and coalesce(array_length(p_invitees, 1), 0) < 1 then
    raise exception 'head-to-head needs at least one opponent';
  end if;
  if p_deadline <= now() + interval '1 hour' or p_deadline > now() + interval '60 days' then
    raise exception 'the deadline must be between 1 hour and 60 days away';
  end if;
  if p_metric::text <> 'manual' and (p_target is null or p_target <= 0) then raise exception 'set a target'; end if;
  if p_metric::text = 'count' and char_length(trim(coalesce(p_unit, ''))) = 0 then raise exception 'say what you are counting (pages, workouts…)'; end if;
  if p_metric::text = 'daily_minutes' and (p_target > 1440 or p_deadline < coalesce(p_starts_at, now()) + interval '1 day') then
    raise exception 'a daily challenge runs at least a day, at most 24 hours a day';
  end if;
  -- measured challenges are checked by the server; there is nothing to prove
  verification := case when p_metric::text in ('focus_minutes', 'sessions', 'streak_days', 'daily_minutes') then 'self' else p_verification end;
  insert into public.challenges (creator_id, room_id, category_id, title, description, format, metric, target,
                                 starts_at, deadline, reward_points, verification, vote_threshold, at_stake, unit)
  values (uid, p_room, cat, trim(p_title), coalesce(p_description, ''), p_format, p_metric, p_target,
          coalesce(p_starts_at, now()), p_deadline, p_reward_points, verification, coalesce(p_vote_threshold, 2),
          coalesce(p_at_stake, true), nullif(trim(coalesce(p_unit, '')), ''))
  returning * into c;
  perform public.require_stake(uid, c.id);
  insert into public.challenge_participants (challenge_id, user_id, status, responded_at)
  values (c.id, uid, 'accepted', now());
  foreach invitee in array coalesce(p_invitees, '{}') loop
    if invitee = uid then continue; end if;
    if not (public.are_friends(uid, invitee) or (p_room is not null and public.is_room_member(p_room, invitee))) then
      raise exception 'you can only challenge friends or room members';
    end if;
    insert into public.challenge_participants (challenge_id, user_id, status, invited_by)
    values (c.id, invitee, 'invited', uid) on conflict do nothing;
    perform public.notify(invitee, uid, 'challenge_invite', jsonb_build_object('challenge_id', c.id, 'title', c.title, 'points', c.reward_points));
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
  if c.status <> 'open' or c.deadline <= now() then raise exception 'challenge is closed'; end if;
  if p_accept then perform public.require_stake(uid, c.id); end if;
  update public.challenge_participants
     set status = case when p_accept then 'accepted'::public.participant_status else 'declined'::public.participant_status end,
         responded_at = now()
   where challenge_id = p_challenge and user_id = uid and status = 'invited';
  if not found then raise exception 'no pending invite'; end if;
  if p_accept then
    perform public.track(uid, 'challenge_accepted', jsonb_build_object('challenge_id', c.id));
    perform public.notify(c.creator_id, uid, 'challenge_accepted', jsonb_build_object('challenge_id', c.id, 'title', c.title));
  end if;
end $$;

create or replace function public.join_challenge(p_challenge uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); c public.challenges;
begin
  select * into c from public.challenges where id = p_challenge;
  if c.status <> 'open' or c.deadline <= now() then raise exception 'challenge is closed'; end if;
  if c.room_id is null or not public.is_room_member(c.room_id, uid) then raise exception 'not allowed'; end if;
  if c.format in ('individual', 'head_to_head') then raise exception 'this challenge is invite-only'; end if;
  perform public.require_stake(uid, c.id);
  insert into public.challenge_participants (challenge_id, user_id, status, responded_at)
  values (c.id, uid, 'accepted', now())
  on conflict (challenge_id, user_id) do update set status = 'accepted', responded_at = now()
  where public.challenge_participants.status in ('invited', 'declined');
  perform public.track(uid, 'challenge_accepted', jsonb_build_object('challenge_id', c.id));
end $$;

-- ---------------------------------------------------------------- leaderboard: earned points only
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
     where t.created_at >= since and t.reason <> 'starter' group by t.user_id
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

-- ---------------------------------------------------------------- grants
revoke execute on function public.grant_starter_points(), public.available_points(uuid), public.require_stake(uuid, uuid),
  public.settle_win(uuid, uuid), public.settle_loss(uuid, uuid), public.settle_challenge(uuid),
  public.auto_complete_measured(uuid), public.challenge_measured_success(uuid, uuid), public.challenge_required_days(uuid, uuid)
  from public, anon, authenticated;
grant execute on function
  public.create_challenge(text, text, text, public.challenge_format, public.challenge_metric, numeric, timestamptz,
    integer, public.verification_method, integer, uuid, uuid[], timestamptz, boolean, text),
  public.points_summary(), public.refresh_challenge(uuid), public.challenge_board(uuid),
  public.log_challenge_progress(uuid, numeric, text)
to authenticated;

-- ---------------------------------------------------------------- session history
-- Your own finished sessions, including rooms you have since left (which RLS would hide).
create or replace function public.my_session_history(p_before timestamptz default null, p_limit integer default 50)
returns table (session_id uuid, room_id uuid, room_name text, starts_at timestamptz, duration_seconds integer,
               focused_seconds integer, objective text, goal_status text, completed_goal boolean,
               phone_away_kept boolean, lock_broken boolean)
language sql stable security definer set search_path = '' as $$
  select s.id, s.room_id, r.name, s.starts_at, s.duration_seconds, fp.focused_seconds, fp.objective,
         fp.goal_status::text, fp.completed_goal, fp.phone_away_kept, fp.lock_broken_at is not null
    from public.focus_participants fp
    join public.focus_sessions s on s.id = fp.session_id
    left join public.rooms r on r.id = s.room_id
   where fp.user_id = public.require_auth()
     and fp.finalized_at is not null
     and (p_before is null or s.starts_at < p_before)
   order by s.starts_at desc
   limit least(greatest(coalesce(p_limit, 50), 1), 100);
$$;
revoke all on function public.my_session_history(timestamptz, integer) from public, anon;
grant execute on function public.my_session_history(timestamptz, integer) to authenticated;
