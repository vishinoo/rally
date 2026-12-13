-- Points at stake: the "Midterm Grind" loop, first-to-finish, counted, daily, proof with grace.
begin;
select plan(34);

create temp table ids as select
  public._t_user('v@example.test', 'vishnu') as vishnu,
  public._t_user('a@example.test', 'alex') as alex,
  public._t_user('j@example.test', 'jason') as jason,
  public._t_user('m@example.test', 'maya') as maya,
  public._t_user('s@example.test', 'stranger') as stranger;
grant select on ids to authenticated;

-- everyone is friends with vishnu
insert into public.friendships (requester_id, addressee_id, status, responded_at)
select (select vishnu from ids), u, 'accepted', now() from (select alex as u from ids union all select jason from ids union all select maya from ids) x;

-- finished focus time for a user, starting at p_at, in chunks of up to 240 minutes
create or replace function pg_temp.focus(p_user uuid, p_minutes integer, p_at timestamptz) returns void language plpgsql as $$
declare left_ integer := p_minutes; chunk integer; sid uuid; t timestamptz := p_at;
begin
  while left_ > 0 loop
    chunk := least(240, left_);
    insert into public.focus_sessions (room_id, created_by, status, duration_seconds, break_seconds, starts_at, ends_at, break_ends_at, completed_at)
    values (null, p_user, 'completed', chunk * 60, 0, t, t + make_interval(mins => chunk), t + make_interval(mins => chunk), t + make_interval(mins => chunk))
    returning id into sid;
    insert into public.focus_participants (session_id, user_id, joined_at, focused_seconds, finalized_at)
    values (sid, p_user, t, chunk * 60, t + make_interval(mins => chunk));
    t := t + make_interval(mins => chunk + 1);
    left_ := left_ - chunk;
  end loop;
end $$;

select is((select total_points from public.profiles where id = (select jason from ids)), 100, 'every account starts with 100 points');

-- ---------------------------------------------------------------- Midterm Grind: study 15 hours, 100 at stake
select public._t_as((select vishnu from ids));
create temp table mg on commit drop as select * from public.create_challenge('Midterm grind: study 15 hours', '', 'focus_time', 'group', 'focus_minutes', 900,
  now() + interval '7 days', 100, 'self', 2, null, array[(select alex from ids), (select jason from ids), (select maya from ids)]::uuid[]);
select is((public.points_summary() ->> 'available')::int, 0, 'the stake is committed: 0 points free');
select throws_ok($$select public.create_challenge('Another one', '', 'focus_time', 'group', 'sessions', 3, now() + interval '3 days', 50, 'self')$$,
  'you have 0 points free; this challenge needs 50', 'cannot stake points you don''t have');
select lives_ok($$select public.create_challenge('Friendly one', '', 'focus_time', 'individual', 'sessions', 3, now() + interval '3 days', 0, 'self')$$,
  'a zero-point challenge needs no balance');
select public._t_reset();
grant select on mg to authenticated;
select is((select verification::text from mg), 'self', 'measured challenges need no proof');

select public._t_as((select alex from ids)); select public.respond_challenge((select id from mg), true); select public._t_reset();
select public._t_as((select jason from ids)); select public.respond_challenge((select id from mg), true); select public._t_reset();
select public._t_as((select maya from ids)); select public.respond_challenge((select id from mg), true); select public._t_reset();

-- the week happens (window moved back so sessions fit inside it)
update public.challenges set starts_at = now() - interval '7 days' where id = (select id from mg);
select pg_temp.focus((select alex from ids), 900, now() - interval '6 days');
select pg_temp.focus((select vishnu from ids), 900, now() - interval '5 days');
select pg_temp.focus((select maya from ids), 900, now() - interval '4 days');
select pg_temp.focus((select jason from ids), 480, now() - interval '3 days');

select public._t_as((select jason from ids));
select is((select string_agg(progress::int::text, ',' order by progress desc) from public.challenge_board((select id from mg))), '900,900,900,480',
  'everyone''s progress is visible to participants');
select public.refresh_challenge((select id from mg));
select public._t_reset();
select is((select count(*)::int from public.challenge_participants where challenge_id = (select id from mg) and status = 'completed'), 3,
  'reaching the target wins right away');
select is((select status::text from public.challenge_participants where challenge_id = (select id from mg) and user_id = (select jason from ids)), 'accepted',
  'jason is still going');

-- Sunday night
update public.challenges set deadline = now() - interval '1 minute' where id = (select id from mg);
select ok(public.expire_challenges() >= 1, 'deadline settles the challenge');
select is((select status::text from public.challenges where id = (select id from mg)), 'completed', 'challenge closed');
select is((select points_delta from public.challenge_participants where challenge_id = (select id from mg) and user_id = (select alex from ids)), 100, 'alex +100');
select is((select points_delta from public.challenge_participants where challenge_id = (select id from mg) and user_id = (select jason from ids)), -100, 'jason -100');
select is((select total_points from public.profiles where id = (select jason from ids)), 0, 'jason''s balance goes to 0, never below');
select is((select total_points from public.profiles where id = (select alex from ids)), 200, 'alex doubles up');
select is((select challenges_failed || '/' || challenges_completed from public.profiles where id = (select jason from ids)), '1/0', 'jason''s record shows the loss');
select is((select count(*)::int from public.notifications where user_id = (select jason from ids) and type = 'challenge_lost'), 1, 'jason is told');
select is(public.expire_challenges(), 0, 'settling twice changes nothing');
select is((select count(*)::int from public.point_transactions where source_key = (select id::text from mg)), 4, 'one ledger entry per person');

select public._t_as((select jason from ids));
select is((select points from public.leaderboard('friends', 'all') where username = 'jason'), -100::bigint, 'leaderboards count earned points only (no starter)');
select is((public.points_summary() ->> 'lost')::int, 1, 'points summary has the record');
select public._t_reset();

-- ---------------------------------------------------------------- first to finish wins
select public._t_as((select alex from ids));
create temp table h2h on commit drop as select * from public.create_challenge('First to 2 sessions', '', 'sessions', 'head_to_head', 'sessions', 2,
  now() + interval '3 days', 50, 'self', 2, null, array[(select vishnu from ids)]::uuid[]);
select public._t_reset();
grant select on h2h to authenticated;
select public._t_as((select vishnu from ids)); select public.respond_challenge((select id from h2h), true); select public._t_reset();
update public.challenges set starts_at = now() - interval '2 days' where id = (select id from h2h);
select pg_temp.focus((select vishnu from ids), 50, now() - interval '1 day');
select pg_temp.focus((select vishnu from ids), 50, now() - interval '20 hours');
select public.auto_complete_measured((select id from h2h));
select is((select string_agg(points_delta::text, ',' order by points_delta) from public.challenge_participants where challenge_id = (select id from h2h)), '-50,50',
  'head-to-head: the first to finish takes it, the other loses now');

-- ---------------------------------------------------------------- counted: read 100 pages
select public._t_as((select maya from ids));
create temp table rd on commit drop as select * from public.create_challenge('Read 100 pages', '', 'reading', 'individual', 'count', 100,
  now() + interval '5 days', 50, 'self', 2, null, '{}'::uuid[], null, true, 'pages');
select is(public.log_challenge_progress((select id from rd), 40, 'ch. 1-2'), 40::numeric, 'progress logged');
select public._t_reset();
select public._t_as((select stranger from ids));
select throws_ok(format($$select public.log_challenge_progress(%L, 5)$$, (select id from rd)), 'only accepted participants can log progress', 'outsiders can''t log');
select public._t_reset();
select public._t_as((select maya from ids));
select throws_ok(format($$select public.submit_challenge_proof(%L)$$, (select id from rd)), null, 'cannot finish before the target');
select public.log_challenge_progress((select id from rd), 60);
select is((select verdict::text from public.submit_challenge_proof((select id from rd))), 'approved', 'self-verified at the target');
select public._t_reset();
select is((select status::text from public.challenges where id = (select id from rd)), 'completed', 'counted challenge won');
select public._t_as((select stranger from ids));
select throws_ok($$select public.create_challenge('Count nothing', '', 'reading', 'individual', 'count', 10, now() + interval '2 days', 0, 'self')$$,
  'say what you are counting (pages, workouts…)', 'counted challenges need a unit');
select public._t_reset();

-- ---------------------------------------------------------------- daily: 2 hours every day
select public._t_as((select alex from ids));
create temp table dly on commit drop as select * from public.create_challenge('2 hours a day', '', 'focus_time', 'group', 'daily_minutes', 120,
  date_trunc('day', now()) + interval '2 days', 50, 'self', 2, null, array[(select vishnu from ids)]::uuid[]);
select public._t_reset();
grant select on dly to authenticated;
select public._t_as((select vishnu from ids)); select public.respond_challenge((select id from dly), true); select public._t_reset();
-- shift the window back a day: yesterday and today
update public.challenges set starts_at = starts_at - interval '1 day', deadline = deadline - interval '1 day' where id = (select id from dly);
select pg_temp.focus((select alex from ids), 120, (select starts_at from public.challenges where id = (select id from dly)) + interval '1 minute');
select pg_temp.focus((select alex from ids), 120, date_trunc('day', now()) + interval '1 minute');
select pg_temp.focus((select vishnu from ids), 180, (select starts_at from public.challenges where id = (select id from dly)) + interval '1 minute');
update public.challenges set deadline = now() - interval '1 second' where id = (select id from dly);
select public.settle_challenge((select id from dly));
select is((select string_agg(p.username || ':' || cp.status, ',' order by p.username) from public.challenge_participants cp join public.profiles p on p.id = cp.user_id
           where cp.challenge_id = (select id from dly)), 'alex:completed,vishnu:failed', 'daily: every day must hit the target');

-- ---------------------------------------------------------------- proof waiting for votes gets 48 hours
select public._t_as((select vishnu from ids));
create temp table pf on commit drop as select * from public.create_challenge('Finish the lab report', '', 'assignments', 'group', 'manual', null,
  now() + interval '2 days', 0, 'vote', 2, null, array[(select maya from ids)]::uuid[]);
select public._t_reset();
grant select on pf to authenticated;
select public._t_as((select maya from ids)); select public.respond_challenge((select id from pf), true); select public.submit_challenge_proof((select id from pf), 'done'); select public._t_reset();
update public.challenges set starts_at = now() - interval '3 days', deadline = now() - interval '1 hour' where id = (select id from pf);
select is(public.settle_challenge((select id from pf)), false, 'pending proof keeps the challenge open in the grace period');
select is((select status::text from public.challenge_participants where challenge_id = (select id from pf) and user_id = (select maya from ids)), 'accepted', 'maya waits for votes');
update public.challenges set deadline = now() - interval '49 hours' where id = (select id from pf);
select public.settle_challenge((select id from pf));
select is((select status::text from public.challenge_participants where challenge_id = (select id from pf) and user_id = (select maya from ids)), 'failed', 'no votes after the grace period is a loss');
select is((select status::text from public.challenges where id = (select id from pf)), 'expired', 'nobody finished: expired');

-- ---------------------------------------------------------------- history
select public._t_as((select jason from ids));
select is((select count(*)::int from public.my_session_history()), 2, 'history lists your finished sessions');
select is((select sum(focused_seconds)::int from public.my_session_history()), 480 * 60, 'with the time you focused');
select public._t_reset();

select * from finish();
rollback;
