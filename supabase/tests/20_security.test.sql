-- RLS and authorization: privacy, self-awarding, profile tampering, membership.
begin;
select plan(20);

create temp table ids as select
  public._t_user('a@example.test', 'alice') as alice,
  public._t_user('b@example.test', 'bob') as bob,
  public._t_user('c@example.test', 'carol') as carol;
grant select on ids to authenticated;

-- profiles
select public._t_as((select alice from ids));
select lives_ok($$update public.profiles set bio = 'hi', display_name = 'Alice' where id = auth.uid()$$, 'users edit their own profile');
select throws_ok($$update public.profiles set total_points = 999999 where id = auth.uid()$$, '42501', null, 'users cannot award themselves points via profile');
select throws_ok($$update public.profiles set is_admin = true where id = auth.uid()$$, '42501', null, 'users cannot make themselves admin');
update public.profiles set bio = 'hacked' where id = (select bob from ids);
select public._t_reset();
select isnt((select bio from public.profiles where id = (select bob from ids)), 'hacked', 'users cannot modify other profiles');

-- points ledger
select public._t_as((select alice from ids));
select throws_ok(format($$insert into public.point_transactions (user_id, amount, reason, source_key) values (%L, 500, 'gift', 'x')$$, (select alice from ids)),
  '42501', null, 'users cannot insert point transactions');
select throws_ok($$select public.award_points(auth.uid(), 500, 'gift', 'x')$$, '42501', null, 'award_points is not callable by clients');
select throws_ok($$select public.finalize_participant(gen_random_uuid(), auth.uid())$$, '42501', null, 'internal finalize is not callable');
select public._t_reset();

-- duplicate rewards are impossible at the ledger level
select ok(public.award_points((select alice from ids), 20, 'session_completed', 'sess-1'), 'first award succeeds');
select ok(not public.award_points((select alice from ids), 20, 'session_completed', 'sess-1'), 'duplicate award is ignored');
select is((select total_points from public.profiles where id = (select alice from ids)), 100 + 20, 'points counted once (on top of 100 starter points)');

-- room privacy
select public._t_as((select alice from ids));
create temp table priv on commit drop as select * from public.create_room('Private', '', 'private');
create temp table pub on commit drop as select * from public.create_room('Open study', '', 'public');
insert into public.room_messages (room_id, user_id, body) values ((select id from priv), auth.uid(), 'secret plans');
select public._t_reset();
grant select on priv, pub to authenticated;

select public._t_as((select bob from ids));
select is((select count(*)::int from public.rooms where id = (select id from priv)), 0, 'private room hidden from non-members');
select is((select count(*)::int from public.rooms where id = (select id from pub)), 1, 'public room discoverable');
select is((select count(*)::int from public.room_messages where room_id = (select id from priv)), 0, 'private room messages hidden');
select throws_ok(format($$select public.join_public_room(%L)$$, (select id from priv)), null, 'cannot join a private room without invite');
select throws_ok(format($$select public.start_session(%L, 1500)$$, (select id from pub)), 'join the room first', 'non-members cannot start sessions');
select throws_ok(format($$insert into public.room_messages (room_id, user_id, body) values (%L, auth.uid(), 'hi')$$, (select id from pub)),
  '42501', null, 'non-members cannot post in a room');
select lives_ok(format($$select public.join_public_room(%L)$$, (select id from pub)), 'anyone can join a public room');
select throws_ok(format($$insert into public.room_messages (room_id, user_id, body) values (%L, %L, 'spoof')$$, (select id from pub), (select alice from ids)),
  '42501', null, 'cannot post as someone else');
select public._t_reset();

-- moderation: owner bans bob; bob cannot rejoin
select public._t_as((select alice from ids));
select lives_ok(format($$select public.moderate_member(%L, %L, 'ban')$$, (select id from pub), (select bob from ids)), 'owner can ban');
select public._t_reset();
select public._t_as((select bob from ids));
select throws_ok(format($$select public.join_public_room(%L)$$, (select id from pub)), 'you cannot join this room', 'banned users cannot rejoin');
select public._t_reset();

select * from finish();
rollback;
