# Blocking chosen apps, goals, and group confirmation

Addendum to `BUILD_SPEC.md` and `specs/timelapse-and-lock.md`. Implemented by migration
`20261212000600_goals_and_blocking.sql`, the `rally-focus` native module, and the app screens listed at the end.

## 1. What other apps do

| App | Blocking | Goals | Accountability / proof | What Rally takes from it |
|---|---|---|---|---|
| **Opal** | Block lists you pick with Apple's picker (apps, categories, sites); "Deep Focus" sessions you can't end early | Screen-time targets | Solo; streaks and a "focus score" | Block **only** the apps you choose is the default people expect. Hard mode exists but is opt-in. |
| **one sec / ScreenZen** | Friction, not blocking: a pause or breathing prompt before Instagram opens | Fewer opens | Solo stats | Not for sessions: during a lock-in, a pause is too easy to skip. |
| **Forest** | Allow-list ("deep focus"): leave the app and your tree dies; group planting | Minutes focused | A group tree dies if anyone leaves | Shared stakes: your room sees when you break your lock. Rally already does this. |
| **YPT (Yeolpumta)** | Optional app block | **Daily study-time target**, measured by the timer | Study groups with a group dashboard and ranking | Weekly **hour targets**, measured by the server, for you and for the room. |
| **Focusmate** | None | State your goal at the start of a session | Partner sees you on video and asks how it went at the end | The per-session goal, checked in at the break **by the people who were there**. |
| **Habitica parties** | None | Habits and dailies | Missed dailies hurt the whole party | Group goals where the room's total matters, not just yours. |
| **StickK / Beeminder** | None | Commitments with a deadline | A referee confirms; data-tracked goals need no referee | Anything the server can measure never needs a vote. Only claims ("I finished chapter 7") need people to confirm them. |

The pattern: **measure what can be measured, have people confirm what can't, and make breaking the commitment visible.**

## 2. Blocking: chosen apps, or everything

iOS Screen Time gives Rally two ways to shield apps. Both are supported, chosen per device:

- **Block my list (default).** Only the apps, categories and websites you picked are blocked, for example Instagram, YouTube and TikTok.
  - `shield.applications = tokens`
  - `shield.applicationCategories = .specific(categories)`
  - `shield.webDomains = sites`
- **Strict.** Everything is blocked except Phone, Rally, and the apps you allow (Spotify, Notes, a calculator).
  - `shield.applicationCategories = .all(except: allowed)`

Apple's rules this has to live with:

- **Rally can't pre-select "Instagram".** Apple keeps app identities private: apps are opaque tokens chosen by the user in Apple's own picker (`FamilyActivityPicker`). Rally can't read names, and can't ship a default list. The first time you lock in "Block my list" mode with an empty list, Rally opens the picker, with Instagram, YouTube and TikTok suggested in the explainer text.
- **Tokens only work on the phone that picked them.** A room can't push a block list to everyone. What a room *can* set is a **lock policy**:
  - `any` (default): each person's own list counts.
  - `strict`: phone-away points count only for Strict-mode locks. In a strict room, Rally automatically locks in Strict mode.
- **A list can hold at most 50 apps.** Rally warns past 50 and suggests picking a category instead.
- **Rally shows your list as icons** using Apple's `Label(token)` inside a native view (`SelectedAppsView`), so you can see what you picked without Rally ever learning the names.
- **The server records how you locked**, so the room sees it ("locked 4 apps" vs "locked everything"): `lock_scope` (`blocklist` / `allowlist`) and `lock_blocked_count`. This is client-reported, the same trust level as the lock itself. The deterrent is that the room sees it.

## 3. Goals: three layers, each measured differently

| Layer | Example | Who sets it | How it's measured | Points |
|---|---|---|---|---|
| **Session goal** (individual) | "Problems 7.12–7.20" | You, per session | You claim it at the break. **The others in that session confirm it** (section 4). | Confirmed: 30 · Undisputed after 12 h: 15 · Self-check (solo, alone, or a room set to self): 10 · Disputed: 0 |
| **Weekly target**, individual | "12 hours this week" | You, on Me › Goals | Server: sum of your counted focus time since Monday 00:00 in your timezone | None; it's a target, not a reward (points already come from sessions) |
| **Weekly target**, group | "Our room: 40 hours this week" | Room owner, in Room settings | Server: sum of every member's focus time in this room's sessions this week, with each person's share | None (the shared bar is the reward) |
| **Challenge** | "First to 10 sessions", "Read ch. 1–5 by Friday" | Anyone, with friends or a room | Auto-measured metrics are checked by the server; manual ones by self, written, photo, or **vote** (already built) | Set per challenge |

**Why time is trustworthy.**
- `focused_seconds` comes from server timestamps: join and leave are clamped to the session's `starts_at` and `ends_at`.
- A session counts only if you were there for at least half of it.
- Phone-away points need a Screen Time lock the device never reported broken.
- Nothing about time is self-reported.

## 4. Group confirmation of session goals

When you say "Yes, I finished" at the break:

1. **Room session, others present, room set to `peer`.**
   - Your claim is `pending`, and the others in that session get a "Confirm Maya's goal" prompt, in the room and as a notification.
   - Only people who were in the same session can vote. They're the ones who saw you work. You can't vote on your own goal, and each person votes once.
   - **Threshold:** `min(3, ceil(others / 2))`, at least 1. That's 1 confirmation when there are 2 of you and 2 when there are 5, capped at 3 for big rooms.
   - The first side to reach the threshold decides it: `confirmed`, or `disputed`.
2. **Solo, alone in the room, or a room set to `self`.** Your claim is `self`, worth 10 points.
3. **Nobody decides within 12 hours** (a cron job runs every 10 min).
   - More confirmations than disputes: `confirmed`.
   - More disputes: `disputed`.
   - A tie or no votes: `unverified`, worth 15 points. That's half credit, on the benefit of the doubt.
4. **Disputed claims** set `completed_goal = false`, so recaps, the "finished their goal" line and challenge stats all agree. The person is notified. The room's activity feed only announces confirmed or self-checked goals.

Edge cases:
- **Someone leaves early:** they can still vote. They were there for part of it.
- **Banned members:** they keep their vote. The vote is about the session, not the room.
- **Session cancelled:** no claims.
- **Reporting:** still allowed up to 24 h after the session ends. Confirmations close 12 h after the session ends, or as soon as a claim is decided.

## 5. Friends

`friends_overview()` returns each friend with:
- live status: studying now, and in which room. Private room names are shown only if you're also a member.
- the time left in their session.
- their minutes this week and their streak.

The Friends screen sorts people who are studying to the top. A friend's row offers:
- **Join**, if you can see their room.
- **Invite to a room**, choosing from your rooms.
- **Challenge**.
- **Remove**.

## 6. Room settings (owner)

- **Lock policy:** Members choose / Strict.
- **Goal check:** Room confirms / Self check-in.
- **Weekly room goal:** off, or 5–168 hours.
- **Default session length.**

## Files

- Database: `supabase/migrations/20261212000600_goals_and_blocking.sql`, tests in `supabase/tests/50_goals_and_blocking.test.sql`
- Native: `RallyShared.swift`, `LockController.swift`, `SelectedAppsView.swift`, `RallyFocusModule.swift`, `index.ts`
- App:
  - `src/features/lock.ts`, `src/core/goals.ts` (+ tests), `src/lib/queries.ts`
  - Screens: `room/[id]`, `room/settings/[id]`, `solo`, `friends`, `focus-settings`, `(tabs)/me`
