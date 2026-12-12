-- Rally V1 schema: tables, constraints, indexes.
-- Security model: every table has RLS enabled (see 20261212000300_rls.sql).
-- Authoritative writes (sessions, points, votes, membership) go through
-- SECURITY DEFINER functions in 20261212000200_functions.sql.

create extension if not exists citext with schema extensions;

-- ---------------------------------------------------------------- enums
create type public.room_visibility as enum ('private', 'public');
create type public.room_role as enum ('owner', 'moderator', 'member');
create type public.friendship_status as enum ('pending', 'accepted', 'declined');
create type public.session_status as enum ('active', 'break', 'completed', 'cancelled');
create type public.phone_away_mode as enum ('honor', 'screen_time');
create type public.challenge_format as enum ('individual', 'head_to_head', 'group', 'weekly', 'streak');
create type public.challenge_metric as enum ('manual', 'focus_minutes', 'sessions', 'streak_days');
create type public.verification_method as enum ('self', 'written', 'image', 'vote');
create type public.challenge_status as enum ('open', 'completed', 'expired', 'cancelled');
create type public.participant_status as enum ('invited', 'accepted', 'declined', 'completed', 'failed');
create type public.submission_verdict as enum ('pending', 'approved', 'rejected');

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username extensions.citext not null unique
    check (username ~ '^[a-zA-Z0-9_]{3,24}$'),
  display_name text not null default '' check (char_length(display_name) <= 60),
  avatar_path text,
  bio text not null default '' check (char_length(bio) <= 280),
  institution text check (char_length(institution) <= 120),
  interests text[] not null default '{}',
  onboarded_at timestamptz,
  -- cached stats: written only by SECURITY DEFINER functions (no column grant)
  total_points integer not null default 0,
  current_streak integer not null default 0,
  longest_streak integer not null default 0,
  last_study_date date,
  total_focus_seconds bigint not null default 0,
  sessions_completed integer not null default 0,
  challenges_completed integer not null default 0,
  is_admin boolean not null default false,
  timezone text not null default 'UTC',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- friends
create table public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles (id) on delete cascade,
  addressee_id uuid not null references public.profiles (id) on delete cascade,
  status public.friendship_status not null default 'pending',
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  check (requester_id <> addressee_id)
);
-- one row per unordered pair
create unique index friendships_pair_uq on public.friendships
  (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index friendships_addressee_idx on public.friendships (addressee_id, status);
create index friendships_requester_idx on public.friendships (requester_id, status);

-- ---------------------------------------------------------------- rooms
create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  description text not null default '' check (char_length(description) <= 280),
  theme text not null default 'library' check (theme in ('library', 'forest', 'brass', 'night', 'paper')),
  visibility public.room_visibility not null default 'private',
  rules text not null default '' check (char_length(rules) <= 1000),
  invite_code text not null unique default lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
  default_duration_seconds integer not null default 1500 check (default_duration_seconds between 300 and 14400),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index rooms_owner_idx on public.rooms (owner_id);
create index rooms_public_idx on public.rooms (visibility, created_at desc) where archived_at is null;

create table public.room_members (
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.room_role not null default 'member',
  is_favourite boolean not null default false,
  banned_at timestamptz,
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);
create index room_members_user_idx on public.room_members (user_id);

create table public.room_invites (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  inviter_id uuid not null references public.profiles (id) on delete cascade,
  invitee_id uuid not null references public.profiles (id) on delete cascade,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (room_id, invitee_id)
);
create index room_invites_invitee_idx on public.room_invites (invitee_id);

create table public.room_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 280),
  kind text not null default 'status' check (kind in ('status', 'chat')),
  created_at timestamptz not null default now()
);
create index room_messages_room_idx on public.room_messages (room_id, created_at desc);
create index room_messages_user_idx on public.room_messages (user_id);

-- ---------------------------------------------------------------- focus sessions
-- starts_at / ends_at / break_ends_at are set only by start_session(); clients
-- compute remaining time from them using the server clock offset.
create table public.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references public.rooms (id) on delete cascade, -- null = solo
  created_by uuid not null references public.profiles (id) on delete cascade,
  status public.session_status not null default 'active',
  duration_seconds integer not null check (duration_seconds between 60 and 14400),
  break_seconds integer not null default 300 check (break_seconds between 0 and 3600),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  break_ends_at timestamptz not null,
  objective text not null default '' check (char_length(objective) <= 140),
  sequence_no integer not null default 1,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at and break_ends_at >= ends_at)
);
-- at most one live session per room
create unique index focus_sessions_one_live_per_room on public.focus_sessions (room_id)
  where status in ('active', 'break') and room_id is not null;
create index focus_sessions_due_idx on public.focus_sessions (status, ends_at) where status in ('active', 'break');
create index focus_sessions_room_idx on public.focus_sessions (room_id, created_at desc);
create index focus_sessions_creator_idx on public.focus_sessions (created_by);

create table public.focus_participants (
  session_id uuid not null references public.focus_sessions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  objective text not null default '' check (char_length(objective) <= 140),
  phone_away_mode public.phone_away_mode,
  phone_away_at timestamptz,
  phone_away_kept boolean,
  completed_goal boolean,
  reported_at timestamptz,
  focused_seconds integer not null default 0,
  finalized_at timestamptz,
  primary key (session_id, user_id)
);
create index focus_participants_user_idx on public.focus_participants (user_id, finalized_at);

create table public.study_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  session_id uuid references public.focus_sessions (id) on delete set null,
  title text not null check (char_length(title) between 1 and 140),
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create index study_goals_user_idx on public.study_goals (user_id, created_at desc);
create index study_goals_session_idx on public.study_goals (session_id);

-- ---------------------------------------------------------------- challenges
-- categories are data, so future domains (fitness, habits) need no schema change
create table public.challenge_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  domain text not null default 'study',
  is_active boolean not null default true
);

create table public.challenges (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles (id) on delete cascade,
  room_id uuid references public.rooms (id) on delete cascade,
  category_id uuid not null references public.challenge_categories (id),
  title text not null check (char_length(title) between 3 and 100),
  description text not null default '' check (char_length(description) <= 1000),
  format public.challenge_format not null default 'individual',
  metric public.challenge_metric not null default 'manual',
  target numeric check (target is null or target > 0),
  starts_at timestamptz not null default now(),
  deadline timestamptz not null,
  reward_points integer not null default 100 check (reward_points between 0 and 1000),
  verification public.verification_method not null default 'self',
  vote_threshold integer not null default 2 check (vote_threshold between 1 and 50),
  status public.challenge_status not null default 'open',
  created_at timestamptz not null default now(),
  check (deadline > starts_at),
  check (metric = 'manual' or target is not null)
);
create index challenges_creator_idx on public.challenges (creator_id);
create index challenges_room_idx on public.challenges (room_id);
create index challenges_category_idx on public.challenges (category_id);
create index challenges_open_deadline_idx on public.challenges (deadline) where status = 'open';

create table public.challenge_participants (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status public.participant_status not null default 'invited',
  invited_by uuid references public.profiles (id) on delete set null,
  responded_at timestamptz,
  completed_at timestamptz,
  primary key (challenge_id, user_id)
);
create index challenge_participants_user_idx on public.challenge_participants (user_id, status);
create index challenge_participants_inviter_idx on public.challenge_participants (invited_by);

create table public.challenge_submissions (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null default '' check (char_length(body) <= 1000),
  image_path text,
  verdict public.submission_verdict not null default 'pending',
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
-- one open (pending) submission per participant at a time
create unique index challenge_submissions_one_pending on public.challenge_submissions (challenge_id, user_id)
  where verdict = 'pending';
create index challenge_submissions_challenge_idx on public.challenge_submissions (challenge_id, created_at desc);
create index challenge_submissions_user_idx on public.challenge_submissions (user_id);

create table public.challenge_votes (
  submission_id uuid not null references public.challenge_submissions (id) on delete cascade,
  voter_id uuid not null references public.profiles (id) on delete cascade,
  approve boolean not null,
  created_at timestamptz not null default now(),
  primary key (submission_id, voter_id) -- one vote per person, ever
);
create index challenge_votes_voter_idx on public.challenge_votes (voter_id);

-- ---------------------------------------------------------------- points ledger
-- Append-only. No UPDATE/DELETE grants. (user_id, reason, source_key) unique
-- => every reward is paid at most once.
create table public.point_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount integer not null check (amount <> 0),
  reason text not null,
  source_key text not null,
  created_at timestamptz not null default now(),
  unique (user_id, reason, source_key)
);
create index point_transactions_user_time_idx on public.point_transactions (user_id, created_at desc);

create table public.achievements (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text not null,
  icon text not null default 'star'
);

create table public.user_achievements (
  user_id uuid not null references public.profiles (id) on delete cascade,
  achievement_id uuid not null references public.achievements (id) on delete cascade,
  earned_at timestamptz not null default now(),
  primary key (user_id, achievement_id)
);
create index user_achievements_achievement_idx on public.user_achievements (achievement_id);

-- ---------------------------------------------------------------- notifications, activity
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  type text not null,
  payload jsonb not null default '{}',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;
create index notifications_actor_idx on public.notifications (actor_id);

create table public.activity_events (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references public.rooms (id) on delete cascade,
  actor_id uuid not null references public.profiles (id) on delete cascade,
  type text not null,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index activity_events_room_idx on public.activity_events (room_id, created_at desc);
create index activity_events_actor_idx on public.activity_events (actor_id, created_at desc);

create table public.push_tokens (
  user_id uuid not null references public.profiles (id) on delete cascade,
  token text not null,
  platform text not null default 'ios',
  updated_at timestamptz not null default now(),
  primary key (user_id, token)
);

-- ---------------------------------------------------------------- analytics
create table public.analytics_events (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles (id) on delete set null,
  name text not null check (name in (
    'account_created', 'room_created', 'room_joined', 'friend_invited',
    'focus_session_started', 'focus_session_completed', 'challenge_created',
    'challenge_accepted', 'challenge_completed', 'challenge_verified',
    'second_session_started'
  )),
  props jsonb not null default '{}',
  occurred_at timestamptz not null default now()
);
create index analytics_events_name_time_idx on public.analytics_events (name, occurred_at);
create index analytics_events_user_time_idx on public.analytics_events (user_id, occurred_at);

-- ---------------------------------------------------------------- updated_at
create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();
create trigger rooms_touch before update on public.rooms
  for each row execute function public.touch_updated_at();
