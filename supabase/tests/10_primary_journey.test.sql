-- Primary journey: create account -> private room -> invite 3 friends -> they
-- join -> 25-minute session -> everyone joins -> same countdown -> session
-- completes (server) -> results -> points once -> leaderboard updates.
begin;
select plan(32);

-- 1. accounts (profile row created by trigger)
create temp table ids as select
  public._t_user('sam@example.test', 'sam') as sam,
  public._t_user('maya@example.test', 'maya') as maya,
  public._t_user('theo@example.test', 'theo') as theo,
  public._t_user('priya@example.test', 'priya') as priya;
grant select on ids to authenticated;

select is((select count(*)::int from public.profiles where username in ('sam', 'maya', 'theo', 'priya')), 4, 'profiles created for new users');
select is((select count(*)::int from public.analytics_events where name = 'account_created'
           and user_id in (select sam from ids union select maya from ids union select theo from ids union select priya from ids)), 4, 'account_created tracked');

-- 2. Sam creates a private room
select public._t_as((select sam from ids));
create temp table r on commit drop as select * from public.create_room('The Late Library', 'Orgo crew', 'private');
select is((select visibility::text from r), 'private', 'room is private');
select is(public.room_role_of((select id from r), (select sam from ids))::text, 'owner', 'creator is owner');
select public._t_reset();
grant select on r to authenticated;

-- 3. friends cannot see the private room before joining
select public._t_as((select maya from ids));
select is((select count(*)::int from public.rooms where id = (select id from r)), 0, 'private room invisible to non-members');
select is((select name from public.room_preview((select invite_code from r))), 'The Late Library', 'invite link shows a preview');
-- 4. they join with the invite code
select lives_ok(format($$select public.join_room_by_code(%L)$$, (select invite_code from r)), 'maya joins by invite link');
select public._t_reset();
select public._t_as((select theo from ids));
select lives_ok(format($$select public.join_room_by_code(%L)$$, (select invite_code from r)), 'theo joins');
select public._t_reset();
select public._t_as((select priya from ids));
select lives_ok(format($$select public.join_room_by_code(%L)$$, (select invite_code from r)), 'priya joins');
select is((select count(*)::int from public.rooms where id = (select id from r)), 1, 'member can now see the room');
select public._t_reset();
select is((select count(*)::int from public.room_members where room_id = (select id from r)), 4, 'four members');

-- 5. Sam starts a 25-minute session; server sets the timestamps
select public._t_as((select sam from ids));
create temp table s on commit drop as select * from public.start_session((select id from r), 1500, 'Finish Ch. 7');
select public._t_reset();
grant select on s to authenticated;
select is((select status::text from s), 'active', 'session active');
select ok((select abs(extract(epoch from (starts_at - now()))) < 2 from s), 'starts_at = server now()');
select is((select extract(epoch from (ends_at - starts_at))::int from s), 1500, 'ends_at = starts_at + 25 min');
select public._t_as((select maya from ids));
select throws_ok(
  format($$select public.start_session(%L, 1500)$$, (select id from r)),
  'a session is already running in this room', 'cannot start a second concurrent session in a room');
select public._t_reset();

-- 6. friends join; 7. everyone sees the same authoritative countdown
select public._t_as((select maya from ids));
select lives_ok(format($$select public.join_session(%L, 'Problem set')$$, (select id from s)), 'maya joins session');
select is((select ends_at from public.focus_sessions where id = (select id from s)), (select ends_at from s), 'maya reads the same ends_at');
select throws_ok(format($$update public.focus_sessions set ends_at = now() where id = %L$$, (select id from s)),
  '42501', null, 'participants cannot modify session timestamps');
select throws_ok(format($$update public.focus_participants set focused_seconds = 99999 where session_id = %L$$, (select id from s)),
  '42501', null, 'participants cannot edit participant records');
select public._t_reset();
select public._t_as((select theo from ids));
select lives_ok(format($$select public.join_session(%L, '')$$, (select id from s)), 'theo joins session');
select lives_ok(format($$select public.set_phone_away(%L, true, 'screen_time', 'allowlist')$$, (select id from s)), 'theo locks his phone (Screen Time)');
select throws_ok(format($$select public.report_result(%L, true, true)$$, (select id from s)), null, 'cannot report while running');
select public._t_reset();
select public._t_as((select priya from ids));
select lives_ok(format($$select public.join_session(%L, '')$$, (select id from s)), 'priya joins session');
select public._t_reset();

-- 8. time passes: simulate by moving the authoritative clock window back 26 minutes
update public.focus_sessions
   set starts_at = starts_at - interval '26 minutes', ends_at = ends_at - interval '26 minutes',
       break_ends_at = break_ends_at - interval '26 minutes'
 where id = (select id from s);
update public.focus_participants set joined_at = joined_at - interval '26 minutes' where session_id = (select id from s);
select public.close_due_sessions();
select is((select status::text from public.focus_sessions where id = (select id from s)), 'break', 'server moved the session to break');

-- 9. results
select public._t_as((select theo from ids));
select is((select completed_goal from public.report_result((select id from s), true, true)), true, 'theo reports completion');
select throws_ok(format($$select public.report_result(%L, true, true)$$, (select id from s)), null, 'cannot report twice');
select public._t_reset();
select public._t_as((select maya from ids));
select lives_ok(format($$select public.report_result(%L, false, null)$$, (select id from s)), 'maya reports');
-- theo's goal is a claim until the others in the session confirm it (3 others: 2 needed)
select is((select public.confirm_goal((select id from s), (select theo from ids), true) ->> 'status'), 'pending', 'one confirmation is not enough with four people');
select public._t_reset();
select public._t_as((select priya from ids));
select is((select public.confirm_goal((select id from s), (select theo from ids), true) ->> 'status'), 'confirmed', 'second confirmation confirms theo''s goal');
select public._t_reset();

-- break ends: unreported participants (sam, priya) are finalized by the server
update public.focus_sessions set break_ends_at = now() - interval '1 second' where id = (select id from s);
select public.close_due_sessions();
select public.close_due_sessions(); -- idempotent

-- 10. points awarded exactly once
select is((select count(*)::int from public.point_transactions where reason = 'session_completed' and source_key = (select id::text from s)), 4,
  'each participant got session points exactly once');
select is((select total_points from public.profiles where id = (select theo from ids)), 100 + 20 + 30 + 15 + 5,
  'theo: session + goal + verified phone lock + first study day');

-- 11. leaderboard reflects it
select public._t_as((select sam from ids));
select is((select username from public.leaderboard('room', 'week', (select id from r)) where rank = 1), 'theo', 'theo leads the room leaderboard');
select public._t_reset();

select * from finish();
rollback;
