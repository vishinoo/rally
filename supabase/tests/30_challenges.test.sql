-- Challenges: creation, participation, submission authorization, voting
-- eligibility, one vote per person, creator cannot manipulate, rewards once.
begin;
select plan(19);

create temp table ids as select
  public._t_user('p@example.test', 'priya') as priya,
  public._t_user('j@example.test', 'jonah') as jonah,
  public._t_user('l@example.test', 'lena') as lena,
  public._t_user('x@example.test', 'xavier') as xavier;
grant select on ids to authenticated;

-- friendships priya<->jonah, priya<->lena
select public._t_as((select priya from ids));
select public.send_friend_request((select jonah from ids));
select public.send_friend_request((select lena from ids));
select public._t_reset();
select public._t_as((select jonah from ids));
select lives_ok(format($$select public.send_friend_request(%L)$$, (select priya from ids)), 'reverse request accepts the pending one');
select public._t_reset();
select public._t_as((select lena from ids));
select public.respond_friend_request(id, true) from public.friendships where addressee_id = auth.uid();
select public._t_reset();
select ok(public.are_friends((select priya from ids), (select lena from ids)), 'friend request accepted');

-- priya creates a vote-verified group challenge, threshold 2
select public._t_as((select priya from ids));
select throws_ok(format($$select public.create_challenge('Read 100 pages', '', 'reading', 'group', 'manual', null, now() + interval '7 days', 200, 'vote', 2, null, array[%L]::uuid[], null, false)$$,
  (select xavier from ids)), 'you can only challenge friends or room members', 'cannot challenge strangers');
create temp table c on commit drop as select * from public.create_challenge('Read 100 pages', '', 'reading', 'group', 'manual', null,
  now() + interval '7 days', 200, 'vote', 2, null, array[(select jonah from ids), (select lena from ids)]::uuid[], null, false);
select public._t_reset();
grant select on c to authenticated;
select is((select count(*)::int from public.challenge_participants where challenge_id = (select id from c)), 3, 'creator + 2 invitees');

-- strangers cannot see it or submit
select public._t_as((select xavier from ids));
select is((select count(*)::int from public.challenges where id = (select id from c)), 0, 'non-participants cannot see the challenge');
select throws_ok(format($$select public.submit_challenge_proof(%L, 'done')$$, (select id from c)), 'only accepted participants can submit', 'non-participants cannot submit');
select public._t_reset();

-- invited (not yet accepted) cannot submit
select public._t_as((select jonah from ids));
select throws_ok(format($$select public.submit_challenge_proof(%L, 'done')$$, (select id from c)), 'only accepted participants can submit', 'must accept before submitting');
select lives_ok(format($$select public.respond_challenge(%L, true)$$, (select id from c)), 'jonah accepts');
select public._t_reset();
select public._t_as((select lena from ids));
select lives_ok(format($$select public.respond_challenge(%L, true)$$, (select id from c)), 'lena accepts');
select public._t_reset();

-- priya submits proof
select public._t_as((select priya from ids));
create temp table sub on commit drop as select * from public.submit_challenge_proof((select id from c), 'Finished on the train');
select is((select verdict::text from sub), 'pending', 'vote-verified submission waits for votes');
select public._t_reset();
grant select on sub to authenticated;
select public._t_as((select priya from ids));
select throws_ok(format($$select public.cast_vote(%L, true)$$, (select id from sub)), 'you cannot vote on your own submission', 'no self-voting');
select throws_ok(format($$update public.challenge_submissions set verdict = 'approved' where id = %L$$, (select id from sub)), '42501', null, 'creator cannot set the verdict directly');
select throws_ok(format($$insert into public.challenge_votes (submission_id, voter_id, approve) values (%L, %L, true)$$, (select id from sub), (select jonah from ids)),
  '42501', null, 'cannot insert votes directly (or for others)');
select public._t_reset();

select public._t_as((select xavier from ids));
select throws_ok(format($$select public.cast_vote(%L, true)$$, (select id from sub)), 'you are not eligible to vote on this', 'non-participants cannot vote');
select public._t_reset();

select public._t_as((select jonah from ids));
select is((select cast_vote ->> 'verdict' from public.cast_vote((select id from sub), true)), 'pending', 'one approval of two needed');
select throws_ok(format($$select public.cast_vote(%L, false)$$, (select id from sub)), '23505', null, 'each member votes only once');
select public._t_reset();
select public._t_as((select lena from ids));
select is((select cast_vote ->> 'verdict' from public.cast_vote((select id from sub), true)), 'approved', 'threshold reached: approved');
select public._t_reset();

select is((select sum(amount)::int from public.point_transactions where user_id = (select priya from ids) and reason = 'challenge_completed'), 200, 'reward paid once');
select is((select status::text from public.challenge_participants where challenge_id = (select id from c) and user_id = (select priya from ids)), 'completed', 'participant completed');

select * from finish();
rollback;
