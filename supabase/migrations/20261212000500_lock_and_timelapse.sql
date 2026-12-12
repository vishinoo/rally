-- Real phone lock (Screen Time) + group timelapse recaps.
-- Design: specs/timelapse-and-lock.md.
-- Rules changed here:
--   * Phone-away points (+15) are earned only in 'screen_time' mode and are
--     verified by the server at finalize: kept = lock never broken. Nobody
--     self-reports. 'honor' mode ("Phone down, not locked") earns no points.
--   * Sessions in a room chain into a "lock-in" (back-to-back sessions); a
--     recap covers a lock-in.

-- ---------------------------------------------------------------- columns & tables
alter table public.focus_sessions add column lockin_id uuid not null default gen_random_uuid();
create index focus_sessions_lockin_idx on public.focus_sessions (lockin_id);

alter table public.focus_participants
  add column film_opt_in boolean not null default false,
  add column clip_path text,
  add column clip_frames integer check (clip_frames is null or clip_frames >= 0),
  add column lock_broken_at timestamptz,
  add column lock_broken_reason text check (lock_broken_reason in ('emergency_unlock', 'authorization_revoked'));

alter table public.profiles add column recap_opt_in boolean not null default true;
grant update (recap_opt_in) on public.profiles to authenticated;

create table public.recaps (
  id uuid primary key default gen_random_uuid(),
  lockin_id uuid not null,
  room_id uuid references public.rooms (id) on delete cascade,
  created_by uuid not null references public.profiles (id) on delete cascade,
  people integer not null check (people between 1 and 6),
  focus_seconds integer not null check (focus_seconds >= 0),
  shared_to text check (shared_to in ('photos', 'share_sheet')),
  created_at timestamptz not null default now()
);
create index recaps_lockin_idx on public.recaps (lockin_id);
create index recaps_room_idx on public.recaps (room_id);
create index recaps_creator_idx on public.recaps (created_by);
alter table public.recaps enable row level security;
-- Recaps are visible to members of the room they came from (or their creator).
create policy "recaps: creator or room members" on public.recaps
  for select to authenticated
  using (created_by = (select auth.uid()) or (room_id is not null and public.is_room_member(room_id)));
grant select on public.recaps to authenticated;

alter table public.analytics_events drop constraint analytics_events_name_check;
alter table public.analytics_events add constraint analytics_events_name_check check (name in (
  'account_created', 'room_created', 'room_joined', 'friend_invited',
  'focus_session_started', 'focus_session_completed', 'challenge_created',
  'challenge_accepted', 'challenge_completed', 'challenge_verified',
  'second_session_started', 'recap_created', 'recap_shared'
));

-- ---------------------------------------------------------------- lock-in chaining
create or replace function public.start_session(
  p_room uuid, p_duration_seconds integer, p_objective text default '', p_break_seconds integer default 300)
returns public.focus_sessions language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); s public.focus_sessions; live uuid; seq integer := 1; r public.rooms;
        prev public.focus_sessions; lockin uuid := gen_random_uuid();
begin
  if p_duration_seconds not between 60 and 14400 then raise exception 'duration must be 1–240 minutes'; end if;
  if p_room is not null then
    if not public.is_room_member(p_room, uid) then raise exception 'join the room first'; end if;
    select * into r from public.rooms where id = p_room and archived_at is null;
    if r.id is null then raise exception 'room not found'; end if;
    for live in select id from public.focus_sessions where room_id = p_room and status in ('active', 'break') loop
      perform public.advance_session(live);
    end loop;
    if exists (select 1 from public.focus_sessions where room_id = p_room and status = 'active') then
      raise exception 'a session is already running in this room';
    end if;
    select coalesce(max(sequence_no), 0) + 1 into seq from public.focus_sessions
     where room_id = p_room and created_at > now() - interval '12 hours';
    -- chain into the previous lock-in if it ended within its break + 2 minutes
    select * into prev from public.focus_sessions
     where room_id = p_room and status <> 'cancelled'
     order by ends_at desc limit 1;
    if prev.id is not null and prev.ends_at > now() - make_interval(secs => prev.break_seconds + 120) then
      lockin := prev.lockin_id;
    end if;
    for live in select id from public.focus_sessions where room_id = p_room and status = 'break' loop
      update public.focus_sessions set status = 'completed', completed_at = now() where id = live;
      perform public.advance_session(live);
    end loop;
  end if;
  insert into public.focus_sessions (room_id, created_by, duration_seconds, break_seconds, starts_at, ends_at, break_ends_at, objective, sequence_no, lockin_id)
  values (p_room, uid, p_duration_seconds, p_break_seconds, now(),
          now() + make_interval(secs => p_duration_seconds),
          now() + make_interval(secs => p_duration_seconds + p_break_seconds),
          coalesce(p_objective, ''), seq, lockin)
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

-- ---------------------------------------------------------------- verified phone-away
create or replace function public.finalize_participant(p_session uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.focus_sessions; fp public.focus_participants; secs integer; counted boolean; kept boolean;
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
  -- Screen Time lock is verified: kept unless the device reported a break.
  kept := case when fp.phone_away_mode = 'screen_time' and fp.phone_away_at is not null
               then fp.lock_broken_at is null and counted
               else null end;
  update public.focus_participants set finalized_at = now(), focused_seconds = secs, phone_away_kept = kept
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
  if kept then
    perform public.award_points(p_user, 15, 'phone_away_kept', p_session::text);
  end if;
  perform public.check_achievements(p_user);
end $$;

-- The phone-away answer is no longer self-reported; p_phone_away_kept is
-- accepted for API compatibility and ignored.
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
  update public.focus_participants set completed_goal = p_completed_goal, reported_at = now()
   where session_id = p_session and user_id = uid
  returning * into fp;
  if p_completed_goal then
    perform public.award_points(uid, 30, 'goal_confirmed', p_session::text);
    if s.room_id is not null then
      perform public.log_activity(s.room_id, uid, 'goal_completed', jsonb_build_object('session_id', s.id, 'objective', fp.objective));
    end if;
  end if;
  perform public.finalize_participant(p_session, uid);
  select * into fp from public.focus_participants where session_id = p_session and user_id = uid;
  return fp;
end $$;

-- Device reports that the lock ended early (emergency unlock, or Screen Time
-- permission revoked). Loses the phone-away points; the room is told.
create or replace function public.report_lock_broken(p_session uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); s public.focus_sessions;
begin
  if p_reason not in ('emergency_unlock', 'authorization_revoked') then raise exception 'unknown reason'; end if;
  select * into s from public.focus_sessions where id = p_session;
  update public.focus_participants
     set lock_broken_at = now(), lock_broken_reason = p_reason
   where session_id = p_session and user_id = uid
     and phone_away_mode = 'screen_time' and phone_away_at is not null
     and lock_broken_at is null and finalized_at is null;
  if found and s.room_id is not null then
    perform public.log_activity(s.room_id, uid, 'lock_broken', jsonb_build_object('session_id', s.id, 'reason', p_reason));
  end if;
end $$;

-- ---------------------------------------------------------------- timelapse
create or replace function public.set_film_opt_in(p_session uuid, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth();
begin
  update public.focus_participants fp set film_opt_in = p_on
    from public.focus_sessions s
   where fp.session_id = p_session and fp.user_id = uid and s.id = fp.session_id and s.status in ('active', 'break');
  if not found then raise exception 'you are not in a running session'; end if;
end $$;

create or replace function public.register_clip(p_session uuid, p_path text, p_frames integer)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth();
begin
  if p_path <> p_session::text || '/' || uid::text || '/clip.mp4' then raise exception 'invalid clip path'; end if;
  update public.focus_participants set clip_path = p_path, clip_frames = greatest(0, p_frames)
   where session_id = p_session and user_id = uid and film_opt_in;
  if not found then raise exception 'turn on filming for this session first'; end if;
end $$;

-- Everything the device needs to compose the recap for a lock-in. Only people
-- who filmed AND allow group recaps are included. Caller must have taken part.
create or replace function public.recap_manifest(p_lockin uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); result jsonb;
begin
  if not exists (
    select 1 from public.focus_participants fp join public.focus_sessions s on s.id = fp.session_id
     where s.lockin_id = p_lockin and fp.user_id = uid
  ) then
    raise exception 'you were not part of this lock-in';
  end if;
  with sess as (
    select * from public.focus_sessions where lockin_id = p_lockin and status <> 'cancelled'
  ), people as (
    select fp.user_id,
           coalesce(nullif(p.display_name, ''), p.username::text) as name,
           (array_agg(fp.objective order by s.starts_at desc) filter (where fp.objective <> ''))[1] as goal,
           bool_or(coalesce(fp.completed_goal, false)) as completed_goal,
           sum(fp.focused_seconds)::integer as focus_seconds,
           array_agg(fp.clip_path order by s.starts_at) filter (where fp.clip_path is not null) as clip_paths,
           coalesce(sum(fp.clip_frames), 0)::integer as frames,
           bool_or(fp.lock_broken_at is not null) as phone_touched
      from public.focus_participants fp
      join sess s on s.id = fp.session_id
      join public.profiles p on p.id = fp.user_id
     where fp.film_opt_in and p.recap_opt_in
     group by fp.user_id, p.display_name, p.username
  )
  select jsonb_build_object(
    'lockin_id', p_lockin,
    'room_id', (select room_id from sess limit 1),
    'room_name', (select r.name from public.rooms r where r.id = (select room_id from sess limit 1)),
    'sessions', (select count(*) from sess),
    'starts_at', (select min(starts_at) from sess),
    'ends_at', (select max(ends_at) from sess),
    'focus_seconds', (select coalesce(sum(duration_seconds), 0) from sess),
    'participants_total', (select count(distinct fp.user_id) from public.focus_participants fp join sess s on s.id = fp.session_id),
    'people', coalesce((select jsonb_agg(to_jsonb(people) order by name) from people where clip_paths is not null), '[]'::jsonb)
  ) into result;
  return result;
end $$;

create or replace function public.log_recap(p_lockin uuid, p_people integer, p_focus_seconds integer, p_shared_to text default null)
returns public.recaps language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_auth(); rc public.recaps; room uuid;
begin
  select s.room_id into room from public.focus_participants fp join public.focus_sessions s on s.id = fp.session_id
   where s.lockin_id = p_lockin and fp.user_id = uid limit 1;
  if not found then raise exception 'you were not part of this lock-in'; end if;
  insert into public.recaps (lockin_id, room_id, created_by, people, focus_seconds, shared_to)
  values (p_lockin, room, uid, p_people, p_focus_seconds, p_shared_to) returning * into rc;
  perform public.track(uid, case when p_shared_to is null then 'recap_created' else 'recap_shared' end,
                       jsonb_build_object('lockin_id', p_lockin, 'people', p_people, 'shared_to', p_shared_to));
  return rc;
end $$;

-- Clips older than 7 days: the cleanup-timelapses Edge Function deletes the
-- files through the Storage API, then calls this to clear the paths.
create or replace function public.expired_clips()
returns table (session_id uuid, user_id uuid, clip_path text)
language sql stable security definer set search_path = '' as $$
  select fp.session_id, fp.user_id, fp.clip_path
    from public.focus_participants fp join public.focus_sessions s on s.id = fp.session_id
   where fp.clip_path is not null and s.ends_at < now() - interval '7 days'
   limit 500
$$;
create or replace function public.clear_clip(p_session uuid, p_user uuid)
returns void language sql security definer set search_path = '' as $$
  update public.focus_participants set clip_path = null where session_id = p_session and user_id = p_user;
$$;

-- ---------------------------------------------------------------- storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('timelapses', 'timelapses', false, 52428800, array['video/mp4', 'video/quicktime'])
on conflict (id) do nothing;

-- timelapses/<session_id>/<user_id>/clip.mp4: upload own clip only after opting in.
create policy "timelapses: own clip after opt-in" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'timelapses'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and exists (select 1 from public.focus_participants fp
                 where fp.session_id::text = (storage.foldername(name))[1]
                   and fp.user_id = (select auth.uid()) and fp.film_opt_in)
  );
create policy "timelapses: replace own clip" on storage.objects
  for update to authenticated
  using (bucket_id = 'timelapses' and (storage.foldername(name))[2] = (select auth.uid())::text);
create policy "timelapses: delete own clip" on storage.objects
  for delete to authenticated
  using (bucket_id = 'timelapses' and (storage.foldername(name))[2] = (select auth.uid())::text);
-- Readable by participants of any session in the same lock-in (the recap spans the chain).
create policy "timelapses: lock-in participants read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'timelapses'
    and exists (
      select 1 from public.focus_sessions clip_s
        join public.focus_sessions my_s on my_s.lockin_id = clip_s.lockin_id
        join public.focus_participants me on me.session_id = my_s.id and me.user_id = (select auth.uid())
       where clip_s.id::text = (storage.foldername(name))[1]
    )
  );

-- ---------------------------------------------------------------- grants
revoke execute on function public.expired_clips(), public.clear_clip(uuid, uuid) from public, anon, authenticated;
grant execute on function public.expired_clips(), public.clear_clip(uuid, uuid) to service_role;
grant execute on function
  public.report_lock_broken(uuid, text), public.set_film_opt_in(uuid, boolean),
  public.register_clip(uuid, text, integer), public.recap_manifest(uuid),
  public.log_recap(uuid, integer, integer, text)
to authenticated;
alter publication supabase_realtime add table public.recaps;
