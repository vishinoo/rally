# Rally — Build Spec (V1)

Social study rooms for university students: shared focus sessions, accountability, challenges, points.
**Platform:** iPhone app (Expo / React Native) + a small web site (landing page, invite links, password reset, internal analytics).
**Look:** approved via the design prototype before building — https://claude.ai/artifact/6ZH65xkdvDQaHbC74xKmK4
(source files: `design-prototype/project/`).

---

## 1. Stack

| Layer | Choice | Notes |
|---|---|---|
| App | Expo (latest SDK), React Native, TypeScript, **expo-router** | Builds in the cloud with EAS, so no local Xcode is needed |
| Styling | Theme tokens module + `StyleSheet`; `react-native-reanimated` for restrained motion | Tokens mirror the prototype (section 3) |
| Fonts | `expo-font`: Instrument Serif (display), Inter (UI) | |
| Forms | React Hook Form + Zod | Zod schemas are shared with Edge Functions |
| Data | `@supabase/supabase-js`, session kept in `expo-secure-store` | |
| Server state | TanStack Query + Supabase Realtime invalidation | |
| Auth | **Sign in with Apple** (`expo-apple-authentication` → `supabase.auth.signInWithIdToken`), email + password as a fallback, password reset | |
| Backend | Supabase Postgres, RLS, Realtime, Storage, Edge Functions, `pg_cron` | |
| Push | `expo-notifications` + an Edge Function that sends through Expo Push | |
| Web | Next.js on Vercel: `/`, `/i/[code]` (invite fallback), `/reset-password`, `/admin/analytics`, `/.well-known/apple-app-site-association` | |
| Tests | pgTAP (RLS + RPCs), Jest + React Native Testing Library, Maestro (end-to-end primary journey) | |

The service-role key lives only in Edge Functions and Vercel server env vars, never in the app bundle.

## 2. What you need to provide (blockers)

1. **Apple Developer Program** membership ($99/yr). Needed for Sign in with Apple, push notifications, universal links and TestFlight.
2. **Supabase project.** I can create one through the connected Supabase account once you OK it (pick the org and region).
3. **Expo account** (free), for EAS builds.
4. A **domain** for the site and invite links (the prototype uses `rally.app` as a placeholder).
5. Later: Apple's **Family Controls entitlement** (request it early; approval takes weeks). Only needed for real Phone Away blocking.

Until 1 and 3 are done, development runs in the iOS Simulator (needs Xcode) or in Expo Go with email login only. Sign in with Apple needs a dev build.

## 3. Design system (from the prototype)

- **Colours:** charcoal `#1C1D1B`, paper `#F4F1EA`, paper-2 `#EBE6DB`, card `#FFFFFF`, forest `#3F5A47`, sage `#B9D0BE`, brass `#B8864B`, cream `#E9D9B8`, ink-2 `#4A4B47`, muted `#6E6C64`; dark surfaces `#232421` / `#26272A`.
- **Type:** Instrument Serif for headings, timers and big numbers. Inter 400/500/600 for UI text.
- **Shape:** card radius 20–28, pills 999, touch targets ≥ 44. Soft shadows on light surfaces only.
- **Modes:** the live room is dark (calm, "lights low"); everything else is light paper.
- **Status colours:** studying = green dot, break = amber, away = grey, finished = blue. Each status also has a text label, so colour is never the only signal.
- **Avatars:** photo, or initials on a muted tint chosen from a fixed set.
- **Motion:** timer progress, list inserts, haptics on session start and end. Nothing bouncy.

## 4. App screens (expo-router)

```
(auth)/welcome          Sign in with Apple / email
(auth)/onboarding       username → university (optional) → interests → create or join a room → invite → start session
(tabs)/home             greeting, streak / week / points, live rooms, friends studying, challenges, upcoming
(tabs)/rooms            my rooms, favourites, browse public, create
(tabs)/challenges       active / invites / done, create, verify and vote
(tabs)/leaderboard      scope (room / friends) × period (week / month / all time), "how points are counted"
(tabs)/profile          own profile, edit, achievements, points ledger, settings
room/[id]               live room: timer, my goal, phone away, participants, activity, status updates, break mode
room/[id]/settings      name, cover theme, rules, visibility, members, moderation (owner)
profile/[username]      other user's profile, add friend, challenge them
friends                 search, requests, list, invite link
notifications           notification centre, read / unread
invite/[code]           deep-link handler → join room or accept friend
demo                    demo mode (local fixtures, see section 9)
```

## 5. Data model (Supabase migrations)

All tables use UUID primary keys and `created_at` / `updated_at` columns, with RLS turned on for every table.

- `profiles` (id = auth.uid, username unique citext, display_name, avatar_path, bio, institution, interests text[]). Cached stats (`total_points`, `current_streak`, `longest_streak`, `total_focus_seconds`, `sessions_completed`) are written only by triggers.
- `friendships` (requester_id, addressee_id, status pending/accepted/declined/blocked; unique pair)
- `rooms` (owner_id, name, description, theme, visibility private/public, rules, invite_code unique, archived_at)
- `room_members` (room_id, user_id, role owner/moderator/member, is_favourite, banned_at; unique pair)
- `room_invites` (room_id, inviter_id, invitee_id nullable, code, expires_at, max_uses, uses)
- `focus_sessions` (room_id nullable for solo, created_by, duration_seconds, **starts_at, ends_at, status** scheduled/active/break/completed/cancelled, break_seconds, group_objective, sequence_no). Timestamps are set by RPC only.
- `focus_participants` (session_id, user_id, joined_at, objective, phone_away_committed_at, phone_away_kept bool null, completed_goal bool null, focused_seconds, result_reported_at; unique pair)
- `study_goals` (user_id, session_id null, title, done_at)
- `room_messages` (room_id, user_id, body ≤ 280, kind status/chat): status updates and break chat
- `challenge_categories` (slug, name, domain='study'). This makes future fitness and habit categories a data change, not a rewrite.
- `challenges` (creator_id, room_id null, title, description, category_id, format individual/head_to_head/group/weekly/streak, metric manual/focus_hours/sessions/streak_days, target numeric, starts_at, deadline, reward_points, verification self/written/image/vote, vote_threshold, status)
- `challenge_participants` (challenge_id, user_id, status invited/accepted/declined/completed/failed, progress)
- `challenge_submissions` (challenge_id, user_id, body, image_path, submitted_at, verdict pending/approved/rejected)
- `challenge_votes` (submission_id, voter_id, approve bool; **unique (submission_id, voter_id)**, voter ≠ submitter)
- `point_transactions`: **append-only ledger** (user_id, amount, reason, source_type, source_id; **unique (user_id, reason, source_id)**). No UPDATE or DELETE grants.
- `achievements` (slug, name, description, icon), `user_achievements` (unique pair)
- `notifications` (user_id, type, payload jsonb, read_at)
- `activity_events` (room_id null, actor_id, type, payload)
- `push_tokens` (user_id, token, platform)
- `analytics_events` (user_id, name, props, occurred_at). Only events listed in the brief are recorded.

### Writes that need server authority: Postgres RPCs (`security definer`, `search_path` pinned)
`create_room`, `join_room_by_code`, `leave_room`, `start_session(room, duration, objective)` (sets `starts_at = now()`, `ends_at = now() + duration`), `join_session`, `set_objective`, `set_phone_away`, `report_result(session, completed_goal, phone_away_kept)`, `start_next_session`, `submit_challenge_proof`, `cast_vote`, `respond_challenge`, `send_friend_request`, `respond_friend_request`.

- **Session lifecycle:** `pg_cron` runs every 15 seconds (`close_due_sessions()`), moves `active → break` when `ends_at ≤ now()`, and later `break → completed`. Clients never decide when a session ends.
- **Points:** awarded only inside `award_points()`, called from those RPCs and triggers. The ledger's unique key guarantees each reward is paid exactly once.
- **Voting:** `cast_vote` checks that the voter is an accepted participant or a room member, is not the submitter, and has not already voted. When approvals reach `vote_threshold`, it approves the submission and awards points in the same transaction. The creator has no override.

### RLS summary (each policy gets a comment in the migration)
- Profiles: readable by any signed-in user; only `auth.uid() = id` can update, and only non-stat columns (enforced by a column-level grant).
- Rooms: public rooms readable by all; private rooms readable only by members. Updates are owner-only.
- `room_members`, `focus_*`, `room_messages`, `activity_events`: readable by members of the room. Writes go through RPCs only.
- Challenges and submissions: readable by participants (and room members when room-scoped). Submissions can be inserted only by an accepted participant for themselves.
- `point_transactions`, `notifications`: users can read only their own. No client writes.
- Storage: `avatars` is public-read with owner-write. `proofs` is private, readable by challenge participants through signed URLs.

## 6. Realtime and timer sync

- One channel per room, `room:{id}`. **Presence** carries `{status, phone_away, session_id}`. **postgres_changes** watches `focus_sessions`, `focus_participants`, `room_messages` and `activity_events` filtered by `room_id`.
- Clock: the app gets `server_now()` from an RPC on join, measures its offset from the server clock, and shows `remaining = ends_at − (device_now + offset)`. A 1-second tick only redraws the screen.
- Reconnect: when the app returns to the foreground (`AppState` → active) or the channel reconnects, refetch the session row and recompute. Joining halfway is the same code path.
- Subscriptions are torn down when the room screen unmounts.
- Optimistic updates are used only for my own objective, status text and the phone-away toggle.

## 7. Phone Away Mode

- **V1 (honest):** a voluntary commitment. Tapping it records `phone_away_committed_at` and shows the indicator to the room. When the break starts, the app asks "Did you keep it away?" (+15 points if yes, on your word). The wording never claims the app blocks anything.
- **Optional, non-invasive signal:** if the user leaves Rally during a session, the app sends a local notification ("Your room is still focusing") and offers to log the slip. This is never reported automatically.
- **V1.x (native):** a Screen Time module (FamilyControls + ManagedSettings + DeviceActivity), written as an Expo config plugin. With the user's permission it shields their chosen apps during the session. It needs Apple's entitlement and runs only on the user's own device. The `set_phone_away` RPC takes a `mode` (`honor` or `screen_time`) so the database doesn't change.

## 8. Invites

- Rooms have `invite_code`; links look like `https://rally.app/i/{code}`. Universal links open the app if it's installed; otherwise the web page shows the room name and an App Store button, and stores the code for after install.
- The iOS share sheet sends the link through iMessage or WhatsApp in one tap. Friend invites use the same mechanism with a user code.

## 9. Demo mode

Demo content is local fixtures bundled with the app: five fictional Hartwell College students, a live session, challenges, a leaderboard, notifications and activity. It runs entirely client-side through the same UI components, behind a "Demo" badge. **Nothing is written to the database**, so demo data can never mix with real users.

## 10. Analytics

`track(name, props)` inserts into `analytics_events` for: account_created, room_created, room_joined, friend_invited, focus_session_started, focus_session_completed, challenge_created, challenge_accepted, challenge_completed, challenge_verified, second_session_started.
Most are emitted inside the RPCs, so the client can't fake them. `/admin/analytics` on the web, for an admin role only, shows DAU/WAU, rooms created, average participants per room, sessions started and completed, invites sent, and 7-day retention. Retention reads "Not enough data yet" until enough data exists.

## 11. Points (transparent)

Finished focus session +20 · goal confirmed +30 · phone away kept +15 · daily streak +5/day, +50 at 7 days · challenge verified = its reward · joining a group challenge +10.
Time spent in a room without finishing a session earns nothing. Points have no cash value: no payments, no wagering, no withdrawals.

## 12. Build order

1. Repo setup: Expo app (`app/`), web (`web/`), `supabase/` (migrations, functions, pgTAP tests), shared `packages/core` (Zod schemas, types, points rules, timer maths).
2. Design tokens + core components (Button, Card, Avatar, StatusDot, Pill, Timer, TabBar, Sheet), built against the prototype.
3. Supabase schema, RLS, RPCs, cron, pgTAP tests.
4. Auth (Apple + email), onboarding, profile.
5. Rooms, membership, invites, universal links.
6. Live room: sessions, presence, timer sync, break mode, status updates.
7. Challenges, proof uploads, voting.
8. Points ledger, streaks, achievements, leaderboards.
9. Notifications (in-app + push) and Phone Away V1.
10. Demo mode, analytics, web site, Maestro end-to-end test of the primary journey, EAS / TestFlight and Vercel deployment docs, README.

**Primary journey test:** sign up → create a private room → invite 3 → they join → start 25 min → they join the session → everyone sees the same countdown → session ends (server) → everyone reports → points awarded once → leaderboard updates.

## 13. Not in V1

Fitness and habit categories (the schema is ready for them), Android release (likely nearly free with Expo), Screen Time blocking (needs the entitlement), audio streaming (ambient sounds are local files only), payments of any kind.
