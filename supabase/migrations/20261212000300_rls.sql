-- Rally V1 Row Level Security.
-- Principle: clients READ through RLS and WRITE through RPCs (functions file).
-- Direct client writes are allowed only where noted, and are column-limited.

alter table public.profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.room_invites enable row level security;
alter table public.room_messages enable row level security;
alter table public.focus_sessions enable row level security;
alter table public.focus_participants enable row level security;
alter table public.study_goals enable row level security;
alter table public.challenge_categories enable row level security;
alter table public.challenges enable row level security;
alter table public.challenge_participants enable row level security;
alter table public.challenge_submissions enable row level security;
alter table public.challenge_votes enable row level security;
alter table public.point_transactions enable row level security;
alter table public.achievements enable row level security;
alter table public.user_achievements enable row level security;
alter table public.notifications enable row level security;
alter table public.activity_events enable row level security;
alter table public.push_tokens enable row level security;
alter table public.analytics_events enable row level security;

-- Start from zero table privileges for client roles, then grant precisely.
revoke all on all tables in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;
revoke select on public.analytics_events from authenticated; -- admin RPC only

-- ---------------------------------------------------------------- profiles
-- Any signed-in user can read profiles (needed for search, rooms, leaderboards).
create policy "profiles: signed-in users can read" on public.profiles
  for select to authenticated using (true);
-- Users may update only their own row, and only the editable columns below.
-- Stats/points/is_admin have no UPDATE grant, so they cannot be self-awarded.
create policy "profiles: users update own row" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
grant update (username, display_name, avatar_path, bio, institution, interests, onboarded_at, timezone)
  on public.profiles to authenticated;

-- ---------------------------------------------------------------- friendships
-- Visible only to the two people involved. Writes via send/respond RPCs.
create policy "friendships: visible to both parties" on public.friendships
  for select to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id));

-- ---------------------------------------------------------------- rooms
-- Public rooms are discoverable. Private rooms are visible only to members
-- (non-members preview a private room only via room_preview(invite_code)).
create policy "rooms: public or member" on public.rooms
  for select to authenticated
  using (archived_at is null and (visibility = 'public' or public.is_room_member(id)));
-- Owner edits room settings (column-limited). Creation is via create_room().
create policy "rooms: owner updates" on public.rooms
  for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
grant update (name, description, theme, visibility, rules, default_duration_seconds) on public.rooms to authenticated;

-- Membership lists are visible to people who can view the room.
create policy "room_members: visible with room" on public.room_members
  for select to authenticated using (public.can_view_room(room_id));

-- Invites: visible to inviter and invitee.
create policy "room_invites: inviter or invitee" on public.room_invites
  for select to authenticated
  using ((select auth.uid()) in (inviter_id, invitee_id));

-- Status updates / break chat: members read; members post as themselves.
create policy "room_messages: members read" on public.room_messages
  for select to authenticated using (public.is_room_member(room_id));
create policy "room_messages: members post as self" on public.room_messages
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_room_member(room_id));
grant insert (room_id, user_id, body, kind) on public.room_messages to authenticated;

-- ---------------------------------------------------------------- focus sessions
-- Readable by room viewers (public room presence) or, for solo sessions, the owner.
-- No client INSERT/UPDATE: timestamps are authoritative and set by start_session().
create policy "focus_sessions: room viewers or solo owner" on public.focus_sessions
  for select to authenticated
  using (case when room_id is null then created_by = (select auth.uid()) else public.can_view_room(room_id) end);

create policy "focus_participants: visible with session" on public.focus_participants
  for select to authenticated
  using (exists (
    select 1 from public.focus_sessions s where s.id = session_id
      and case when s.room_id is null then s.created_by = (select auth.uid()) else public.can_view_room(s.room_id) end));

-- Personal to-do goals: private to the owner, full CRUD on own rows.
create policy "study_goals: owner all" on public.study_goals
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant insert (user_id, session_id, title, done_at), update (title, done_at), delete on public.study_goals to authenticated;

-- ---------------------------------------------------------------- challenges
create policy "challenge_categories: readable" on public.challenge_categories
  for select to authenticated using (is_active);

-- Visible to participants (incl. invited) and, if room-scoped, room members.
create policy "challenges: members" on public.challenges
  for select to authenticated using (public.is_challenge_member(id));
create policy "challenge_participants: members" on public.challenge_participants
  for select to authenticated using (public.is_challenge_member(challenge_id));
-- Submissions are evidence for the group: visible to challenge members.
-- Insert only via submit_challenge_proof() (checks participation + deadline).
create policy "challenge_submissions: members" on public.challenge_submissions
  for select to authenticated using (public.is_challenge_member(challenge_id));
-- Votes are transparent to challenge members. Insert only via cast_vote()
-- (eligibility, no self-vote, PK guarantees one vote per person).
create policy "challenge_votes: members" on public.challenge_votes
  for select to authenticated
  using (exists (select 1 from public.challenge_submissions s
                  where s.id = submission_id and public.is_challenge_member(s.challenge_id)));

-- ---------------------------------------------------------------- points & achievements
-- Ledger: users see their own transactions only; nobody can write from a client.
create policy "point_transactions: own" on public.point_transactions
  for select to authenticated using (user_id = (select auth.uid()));
create policy "achievements: readable" on public.achievements
  for select to authenticated using (true);
-- Earned achievements are shown on public profiles.
create policy "user_achievements: readable" on public.user_achievements
  for select to authenticated using (true);

-- ---------------------------------------------------------------- notifications, activity
create policy "notifications: own" on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));
create policy "notifications: mark own read" on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant update (read_at) on public.notifications to authenticated;

-- Room activity: room members. Room-less activity: the actor and their friends.
create policy "activity_events: room members or friends" on public.activity_events
  for select to authenticated
  using (case when room_id is not null then public.is_room_member(room_id)
              else actor_id = (select auth.uid()) or public.are_friends(actor_id, (select auth.uid())) end);

-- Push tokens: own rows only.
create policy "push_tokens: own" on public.push_tokens
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant insert, update, delete on public.push_tokens to authenticated;

-- analytics_events: no policies => no client access (admin_analytics() only).

-- ================================================================ realtime
-- postgres_changes respects the SELECT policies above.
alter publication supabase_realtime add table
  public.focus_sessions, public.focus_participants, public.room_messages,
  public.activity_events, public.notifications, public.room_members,
  public.challenge_submissions, public.challenge_votes, public.challenge_participants;

-- Private broadcast/presence channels "room:<uuid>": members only.
create policy "realtime: room members join room channel" on realtime.messages
  for select to authenticated
  using (
    realtime.topic() like 'room:%'
    and public.is_room_member(substr(realtime.topic(), 6)::uuid)
  );
create policy "realtime: room members send presence" on realtime.messages
  for insert to authenticated
  with check (
    realtime.topic() like 'room:%'
    and public.is_room_member(substr(realtime.topic(), 6)::uuid)
  );

-- ================================================================ storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp', 'image/heic']),
  ('proofs', 'proofs', false, 8388608, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

-- avatars/<user_id>/<file>: public read, owner write.
create policy "avatars: owner writes own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars: owner updates own folder" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars: owner deletes own folder" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- proofs/<challenge_id>/<user_id>/<file>: participant uploads own folder;
-- challenge members read (via signed URLs).
create policy "proofs: participant uploads own folder" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'proofs'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and exists (select 1 from public.challenge_participants p
                 where p.challenge_id::text = (storage.foldername(name))[1]
                   and p.user_id = (select auth.uid()) and p.status = 'accepted')
  );
create policy "proofs: challenge members read" on storage.objects
  for select to authenticated
  using (bucket_id = 'proofs' and public.is_challenge_member(((storage.foldername(name))[1])::uuid));
