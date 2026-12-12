-- Blocking scope, strict rooms, group confirmation of goals, weekly progress, friends overview.
begin;
select plan(41);

create temp table ids as select
  public._t_user('a@example.test', 'ana') as ana,
  public._t_user('b@example.test', 'ben') as ben,
  public._t_user('c@example.test', 'cam') as cam,
  public._t_user('d@example.test', 'dev') as dev,       -- room member who was not in the session
  public._t_user('e@example.test', 'eve') as eve;       -- ana's friend, not in the room
grant select on ids to authenticated;

-- threshold table: 1 other -> 1, 2 -> 1, 3 -> 2, 4 -> 2, 9 -> 3 (cap)
select is(array[public.goal_threshold(1), public.goal_threshold(2), public.goal_threshold(3), public.goal_threshold(4), public.goal_threshold(9)],
          array[1, 1, 2, 2, 3], 'confirmation threshold: half the others, 1 to 3');

-- room with ana (owner), ben, cam, dev
select public._t_as((select ana from ids));
create temp table r on commit drop as select * from public.create_room('Orgo', '', 'private');
select public._t_reset();
grant select on r to authenticated;
select public._t_as((select ben from ids)); select public.join_room_by_code((select invite_code from r)); select public._t_reset();
select public._t_as((select cam from ids)); select public.join_room_by_code((select invite_code from r)); select public._t_reset();
select public._t_as((select dev from ids)); select public.join_room_by_code((select invite_code from r)); select public._t_reset();

select public._t_as((select ana from ids));
create temp table s1 on commit drop as select * from public.start_session((select id from r), 1500);
select public._t_reset();
grant select on s1 to authenticated;

-- ---------------------------------------------------------------- blocking scope
select public._t_as((select ana from ids));
select throws_ok(format($$select public.set_phone_away(%L, true, 'screen_time')$$, (select id from s1)), 'lock scope is required', 'a lock must say what it blocks');
select throws_ok(format($$select public.set_phone_away(%L, true, 'screen_time', 'blocklist', 0)$$, (select id from s1)), 'pick at least one app to block', 'an empty block list is refused');
select lives_ok(format($$select public.set_phone_away(%L, true, 'screen_time', 'blocklist', 3)$$, (select id from s1)), 'ana blocks 3 apps');
select is((select lock_scope || ':' || lock_blocked_count from public.focus_participants where session_id = (select id from s1) and user_id = auth.uid()),
          'blocklist:3', 'scope and count are recorded');
select throws_ok(format($$select public.set_phone_away(%L, false, 'honor')$$, (select id from s1)), 'your apps are locked; use emergency unlock to end it early',
  'a running lock cannot be switched off quietly');
select is((select payload ->> 'blocked' from public.activity_events where room_id = (select id from r) and type = 'phone_away' and actor_id = auth.uid()),
          '3', 'the room sees how many apps were blocked');
select public._t_reset();

-- strict room: only "everything except allowed" counts
update public.rooms set lock_policy = 'strict' where id = (select id from r);
select public._t_as((select ben from ids));
select public.join_session((select id from s1), 'Chapter 7 problems');
select throws_ok(format($$select public.set_phone_away(%L, true, 'screen_time', 'blocklist', 5)$$, (select id from s1)), 'this room requires a strict lock', 'strict room refuses a block list');
select lives_ok(format($$select public.set_phone_away(%L, true, 'screen_time', 'allowlist')$$, (select id from s1)), 'strict lock accepted');
-- loophole: emergency unlock, switch to honor, lock again -> still no phone-away points
select public.report_lock_broken((select id from s1), 'emergency_unlock');
select public.set_phone_away((select id from s1), true, 'honor');
select public.set_phone_away((select id from s1), true, 'screen_time', 'allowlist');
select isnt((select lock_broken_at from public.focus_participants where session_id = (select id from s1) and user_id = auth.uid()), null,
            're-locking does not erase an emergency unlock');
select public._t_reset();
update public.rooms set lock_policy = 'any' where id = (select id from r);

select public._t_as((select cam from ids));
select public.join_session((select id from s1), 'Lab report');
select public._t_reset();

-- ---------------------------------------------------------------- end focus, check in
update public.focus_sessions set starts_at = starts_at - interval '30 minutes', ends_at = ends_at - interval '30 minutes',
  break_ends_at = break_ends_at - interval '30 minutes' + interval '10 minutes' where id = (select id from s1);
update public.focus_participants set joined_at = joined_at - interval '30 minutes' where session_id = (select id from s1);
select public.close_due_sessions();

-- ben claims his goal: 2 others in the session (ana, cam) -> 1 confirmation needed
select public._t_as((select ben from ids));
select is((select goal_status from public.report_result((select id from s1), true)), 'pending', 'a claim in a room waits for the others');
select is((select count(*)::int from public.point_transactions where user_id = auth.uid() and reason like 'goal%'), 0, 'no goal points before confirmation');
select throws_ok(format($$select public.confirm_goal(%L, %L, true)$$, (select id from s1), (select ben from ids)), 'you cannot confirm your own goal', 'no self-confirmation');
select public._t_reset();

select is((select count(*)::int from public.notifications where type = 'goal_confirm_requested' and payload ->> 'subject_id' = (select ben::text from ids)),
          2, 'both others are asked to confirm');

-- dev is in the room but wasn't in this session
select public._t_as((select dev from ids));
select throws_ok(format($$select public.confirm_goal(%L, %L, true)$$, (select id from s1), (select ben from ids)), 'only people in this session can confirm goals',
  'only people who were there can confirm');
select is((select count(*)::int from public.goal_confirmations), 0, 'non-participants cannot read confirmations');
select public._t_reset();

select public._t_as((select ana from ids));
select is((select string_agg(username || ':' || needed, ',') from public.pending_goal_claims((select id from r))), 'ben:1', 'ana sees ben''s claim waiting on her');
select public._t_reset();
select public._t_as((select dev from ids));
select is((select count(*)::int from public.pending_goal_claims()), 0, 'people who weren''t there see no claims');
select public._t_reset();
select public._t_as((select ana from ids));
select is((select public.confirm_goal((select id from s1), (select ben from ids), true) ->> 'status'), 'confirmed', 'one confirmation decides it for three people');
select throws_ok(format($$select public.confirm_goal(%L, %L, false)$$, (select id from s1), (select ben from ids)), 'there is nothing to confirm', 'decided claims are closed');
select is((select count(*)::int from public.goal_confirmations), 1, 'participants can read confirmations');
select public._t_reset();
select is((select amount from public.point_transactions where user_id = (select ben from ids) and reason = 'goal_confirmed'), 30, 'confirmed goal earns 30');
select is((select count(*)::int from public.activity_events where type = 'goal_completed' and actor_id = (select ben from ids)), 1, 'room is told once confirmed');

-- cam claims too; ana disputes -> disputed, completed_goal false, no points
select public._t_as((select cam from ids));
select public.report_result((select id from s1), true);
select public._t_reset();
select public._t_as((select ana from ids));
select is((select public.confirm_goal((select id from s1), (select cam from ids), false) ->> 'status'), 'disputed', 'a dispute decides it too');
select public._t_reset();
select is((select completed_goal from public.focus_participants where session_id = (select id from s1) and user_id = (select cam from ids)), false,
          'a disputed goal no longer counts as finished');
select is((select count(*)::int from public.point_transactions where user_id = (select cam from ids) and reason like 'goal%'), 0, 'disputed goal earns nothing');
select is((select count(*)::int from public.notifications where user_id = (select cam from ids) and type = 'goal_disputed'), 1, 'cam is told');

-- ana claims; nobody answers within 12 hours -> unverified, 15 points
select public._t_as((select ana from ids));
select public.report_result((select id from s1), true);
select public._t_reset();
update public.focus_sessions set ends_at = now() - interval '13 hours', starts_at = now() - interval '14 hours',
  break_ends_at = now() - interval '13 hours' where id = (select id from s1);
select is(public.resolve_stale_goal_claims(), 1, 'stale claim resolved');
select is((select goal_status from public.focus_participants where session_id = (select id from s1) and user_id = (select ana from ids)), 'unverified',
          'no votes means unverified');
select is((select amount from public.point_transactions where user_id = (select ana from ids) and reason = 'goal_unverified'), 15, 'unverified earns 15');

-- ---------------------------------------------------------------- self policy and solo
update public.rooms set goal_confirmation = 'self' where id = (select id from r);
select public._t_as((select ana from ids));
create temp table s2 on commit drop as select * from public.start_session((select id from r), 1500);
select public._t_reset();
grant select on s2 to authenticated;
select public._t_as((select ben from ids)); select public.join_session((select id from s2), ''); select public._t_reset();
update public.focus_sessions set status = 'break', ends_at = now() - interval '1 minute', starts_at = now() - interval '26 minutes',
  break_ends_at = now() + interval '4 minutes' where id = (select id from s2);
select public._t_as((select ana from ids));
select is((select goal_status from public.report_result((select id from s2), true)), 'self', 'room set to self check-in');
select public._t_reset();

select public._t_as((select eve from ids));
create temp table s3 on commit drop as select * from public.start_session(null, 1500);
select public._t_reset();
grant select on s3 to authenticated;
update public.focus_sessions set status = 'break', ends_at = now() - interval '1 minute', starts_at = now() - interval '26 minutes',
  break_ends_at = now() + interval '4 minutes' where id = (select id from s3);
select public._t_as((select eve from ids));
select is((select goal_status from public.report_result((select id from s3), true)), 'self', 'solo goals are self-checked');
select is((select amount from public.point_transactions where user_id = auth.uid() and reason = 'goal_self'), 10, 'self-checked goal earns 10');
select public._t_reset();

-- ---------------------------------------------------------------- weekly progress
-- move s1 back into this week so it counts (it was shifted 13 h back above)
update public.focus_sessions set starts_at = now() - interval '1 minute', ends_at = now() + interval '24 minutes' where id = (select id from s1)
  and now() - interval '14 hours' < public.week_start('UTC');
update public.profiles set weekly_goal_minutes = 600 where id = (select ben from ids);
update public.rooms set weekly_goal_minutes = 2400 where id = (select id from r);
select public._t_as((select ben from ids));
select is((public.weekly_progress() ->> 'target_minutes')::int, 600, 'personal weekly target');
select ok((public.weekly_progress() ->> 'minutes')::int >= 25, 'personal minutes come from finalized sessions');
select is((public.weekly_progress((select id from r)) ->> 'target_minutes')::int, 2400, 'room weekly target');
select public._t_reset();
select public._t_as((select eve from ids));
select throws_ok(format($$select public.weekly_progress(%L)$$, (select id from r)), 'room not found', 'non-members cannot see a room''s week');
select public._t_reset();

-- ---------------------------------------------------------------- friends overview
insert into public.friendships (requester_id, addressee_id, status, responded_at) values
  ((select ana from ids), (select eve from ids), 'accepted', now()),
  ((select ana from ids), (select ben from ids), 'accepted', now());
select public._t_as((select ana from ids));
create temp table s4 on commit drop as select * from public.start_session((select id from r), 1500);
select public._t_reset();
select public._t_as((select eve from ids));
select is((select studying from public.friends_overview() where user_id = (select ana from ids)), true, 'friends see you are studying');
select is((select room_name from public.friends_overview() where user_id = (select ana from ids)), null, 'a private room''s name is hidden from non-members');
select public._t_reset();
select public._t_as((select ben from ids));
select is((select room_name from public.friends_overview() where user_id = (select ana from ids)), 'Orgo', 'members of the room see its name');
select is((select count(*)::int from public.friends_overview()), 1, 'only accepted friends are listed');
select public._t_reset();

select * from finish();
rollback;
