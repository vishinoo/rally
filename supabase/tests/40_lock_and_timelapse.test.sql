-- Phone lock verification and timelapse privacy.
begin;
select plan(14);

create temp table ids as select
  public._t_user('m@example.test', 'maya') as maya,
  public._t_user('t@example.test', 'theo') as theo,
  public._t_user('h@example.test', 'honor') as hon,
  public._t_user('o@example.test', 'outsider') as outsider;
grant select on ids to authenticated;

select public._t_as((select maya from ids));
create temp table r on commit drop as select * from public.create_room('Lock-in', '', 'private');
select public._t_reset();
grant select on r to authenticated;
select public._t_as((select theo from ids)); select public.join_room_by_code((select invite_code from r)); select public._t_reset();
select public._t_as((select hon from ids)); select public.join_room_by_code((select invite_code from r)); select public._t_reset();

select public._t_as((select maya from ids));
create temp table s1 on commit drop as select * from public.start_session((select id from r), 1500);
select public.set_phone_away((select id from s1), true, 'screen_time', 'allowlist');
select public.set_film_opt_in((select id from s1), true);
select lives_ok(format($$select public.register_clip(%L, %L, 120)$$, (select id from s1), (select id from s1)::text || '/' || (select maya from ids)::text || '/clip.mp4'), 'register own clip');
select throws_ok(format($$select public.register_clip(%L, %L, 120)$$, (select id from s1), (select id from s1)::text || '/' || (select theo from ids)::text || '/clip.mp4'), 'invalid clip path', 'cannot register a clip as someone else');
select public._t_reset();
grant select on s1 to authenticated;

select public._t_as((select theo from ids));
select public.join_session((select id from s1), '');
select public.set_phone_away((select id from s1), true, 'screen_time', 'allowlist');
select lives_ok(format($$select public.report_lock_broken(%L, 'emergency_unlock')$$, (select id from s1)), 'theo emergency-unlocks');
select throws_ok(format($$select public.register_clip(%L, %L, 10)$$, (select id from s1), (select id from s1)::text || '/' || (select theo from ids)::text || '/clip.mp4'),
  'turn on filming for this session first', 'clip requires opt-in');
select public._t_reset();

select public._t_as((select hon from ids));
select public.join_session((select id from s1), '');
select public.set_phone_away((select id from s1), true, 'honor');
select public._t_reset();

-- outsider cannot read the manifest
select public._t_as((select outsider from ids));
select throws_ok(format($$select public.recap_manifest(%L)$$, (select lockin_id from s1)), 'you were not part of this lock-in', 'non-participants cannot get the recap manifest');
select public._t_reset();

-- end the session and finalize everyone
update public.focus_sessions set starts_at = starts_at - interval '40 minutes', ends_at = ends_at - interval '40 minutes',
  break_ends_at = break_ends_at - interval '40 minutes' where id = (select id from s1);
update public.focus_participants set joined_at = joined_at - interval '40 minutes' where session_id = (select id from s1);
select public.close_due_sessions();

select is((select phone_away_kept from public.focus_participants where session_id = (select id from s1) and user_id = (select maya from ids)), true, 'maya: lock verified kept');
select is((select phone_away_kept from public.focus_participants where session_id = (select id from s1) and user_id = (select theo from ids)), false, 'theo: lock broken');
select is((select count(*)::int from public.point_transactions where reason = 'phone_away_kept' and source_key = (select id::text from s1)), 1, 'only the verified lock earns +15');
select is((select phone_away_kept from public.focus_participants where session_id = (select id from s1) and user_id = (select hon from ids)), null, 'honor mode earns nothing and is not verified');
select is((select count(*)::int from public.activity_events where type = 'lock_broken' and room_id = (select id from r)), 1, 'room sees the unlock');

-- lock-in chaining: the next session within the break joins the same lock-in
update public.focus_sessions set ends_at = now() - interval '1 minute', break_ends_at = now() + interval '4 minutes', status = 'break' where id = (select id from s1);
select public._t_as((select maya from ids));
create temp table s2 on commit drop as select * from public.start_session((select id from r), 1500);
select is((select lockin_id from s2), (select lockin_id from s1), 'back-to-back sessions share a lock-in');
select is((select jsonb_array_length(public.recap_manifest((select lockin_id from s1)) -> 'people')), 1, 'manifest includes only people who filmed');
update public.profiles set recap_opt_in = false where id = auth.uid();
select is((select jsonb_array_length(public.recap_manifest((select lockin_id from s1)) -> 'people')), 0, 'opting out of recaps removes you');
select lives_ok(format($$select public.log_recap(%L, 1, 3000, 'photos')$$, (select lockin_id from s1)), 'recap logged');
select public._t_reset();

select * from finish();
rollback;
