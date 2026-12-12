# Rally: Group Timelapse Recap + Real Phone Lock

Addendum to `BUILD_SPEC.md`. Both features are V1. This replaces §7 (Phone Away) and removes "Screen Time blocking" from §13.

## Why

Points and leaderboards are only interesting inside the group, so nobody posts them. Rally needs every session to end with something people want to post. The answer is a **group split-screen timelapse**: everyone in the room, side by side, hours compressed into 15 seconds, ending on what each person finished.

> "Our 5-person Orgo lock-in, 3 hours in 15 seconds."

Split-screen study timelapses already do well on TikTok. Single-person study apps can only film one person. A study room has the whole group on one shared clock, which is the one thing they can't copy.

The lock makes the timelapse believable. Viewers can see that nobody touched their phone, because they couldn't.

---

## Part 1: Phone lock (Screen Time API)

### What the user experiences
1. **First time:** "Rally locks your other apps while you focus." One system prompt (Face ID / passcode) grants Screen Time access to Rally for this device only. No parent or Family Sharing needed (`.individual` authorization, iOS 16+).
2. **Optional:** choose **allowed apps** (for example Calculator, Notes, a textbook app) with Apple's `FamilyActivityPicker`. Everything else is blocked.
3. **Session starts:** every other app shows a Rally shield screen: *"Locked in with The Late Library · unlocks at 21:25"*. Safari and other web content are blocked too. Phone calls and Emergency SOS can never be blocked by iOS, which is correct.
4. **Break starts (`ends_at`):** apps unlock automatically, **even if Rally was force-quit**, because a system extension does the unlocking (below).
5. **Next session:** the lock comes back on.
6. **Emergency unlock:** a 3-second hold on "Emergency unlock" in the room ends your lock early. The room sees "Maya unlocked her phone", and you lose the phone-away points for that session. Without this, people delete the app the first time they really need their phone.

### How it's built (`app/modules/rally-focus`, Swift, Expo local module)
| Piece | API | Job |
|---|---|---|
| Authorization | `AuthorizationCenter.shared.requestAuthorization(for: .individual)` | One-time permission; status exposed to JS, re-checked whenever the app comes to the foreground |
| Allowed-apps picker | `FamilyActivityPicker` (SwiftUI, shown from a native view) | Opaque tokens saved in the App Group so the extensions can read them |
| Lock | `ManagedSettingsStore(named: "rally.session")`: `shield.applicationCategories = .all(except: allowed)`, `shield.webDomainCategories = .all()` | Applied when the session starts |
| Auto-unlock | `DeviceActivityCenter().startMonitoring(sessionId, during: schedule(starts_at → ends_at))` + **DeviceActivityMonitor extension** whose `intervalDidEnd` clears the store | Unlocks at the server-decided end time even if Rally isn't running |
| Shield screen | **ShieldConfiguration extension** | Charcoal background, room name, unlock time, Rally mark |
| Config plugin | `withRallyFocus` | Adds the `com.apple.developer.family-controls` entitlement, an App Group, and the two extension targets |

**Edge cases**
- DeviceActivity schedules must be **at least 15 minutes** long. Sessions are 25/50/90 minutes, so this is fine. For shorter test sessions, the app clears the lock itself when it's in the foreground at `ends_at`.
- Clock: the schedule uses the server `ends_at` corrected by the measured clock offset (spec §6).
- **Revoking permission** mid-session (Settings → Screen Time) needs the device passcode. When Rally next comes to the foreground and sees `authorizationStatus != .approved` during a locked session, it reports `lock_broken`. The room sees it, and points are lost.
- Android: out of scope for V1.

### Data
`set_phone_away(p_session, p_on, p_mode)` already exists. Changes:
- `screen_time` becomes the only mode that earns phone-away points, and it's **verified automatically**. When the session ends with no `lock_broken_at`, `phone_away_kept = true` (+15). Nobody self-reports anymore.
- `honor` stays only as a no-points fallback for people who decline Screen Time access. The UI calls it "Phone down (not locked)".
- New column `focus_participants.lock_broken_at timestamptz` and RPC `report_lock_broken(p_session uuid, p_reason text)` (`emergency_unlock` | `authorization_revoked`). It writes an `activity_events` row so the room sees it.

### Apple requirements (user action needed, start now)
- **Family Controls (Distribution) entitlement:** request it from Apple at developer.apple.com/contact/request/family-controls-distribution. Approval takes days to weeks. Development builds on your own iPhone work before approval. **TestFlight and the App Store need the approval.**
- Needs the Apple Developer Program membership (already a blocker in spec §2).
- No Xcode on this Mac, so everything builds with **EAS Build** (cloud). Needs the Expo account (spec §2).

---

## Part 2: Group timelapse recap

### What the user experiences
1. **Before the session:** a "Film my timelapse" toggle (off until you turn it on once, then remembered). Prop the phone up, front camera facing you.
2. **During:** the room screen switches to **Film mode**: near-black screen, small timer, dimmed brightness, screen kept awake. The lock means the phone has nothing else to do anyway. A frame is captured every **5 seconds**, silently (video frames, not photos, so there's no shutter sound).
3. If you leave Rally (emergency unlock), capture pauses. Your tile shows a grey "stepped away" card for that stretch. It's honest, and the group finds it funny.
4. **After the lock-in** (one or more chained sessions): each person's clip uploads in the background. Anyone in the room taps **Make our recap**:
   - The video is built **on that phone** in about 5–15 seconds.
   - Preview, edit the caption, then **Save to Photos** or **Share** (TikTok, Instagram and iMessage appear in the iOS share sheet).

### The video (1080×1920, 30 fps, no audio so people add a trending sound)
| Time | What's on screen |
|---|---|
| 0–0.8s | Hook text over the grid: **"Our 5-person Orgo lock-in"** (editable; default built from the person count and room name or group objective) |
| Main | Grid of everyone filmed, compressed to fit. Each tile shows their first name. Centre badge: a **running clock 0:00 → 3:12:00** (the hook: time visibly flying) |
| Last ~2.5s | Every tile **freezes** on its last frame, and each person's goal slides up with **Done** (sage tick) or **Not yet** (muted) |
| End card 1.5s | "3h 12m · 5 people · 4 sessions · 0 phones touched", then the Rally wordmark |

**Grid by number of people filmed:** 1 = full screen; 2 = stacked (1080×960 each); 3–4 = 2×2; 5–6 = 2×3 (540×640 tiles). With 3 or 5 people, the empty tile shows the room's live stats. Up to 6 filmed; anyone else is mentioned in the end card ("+2 studying off-camera").

**Length:** `clamp(frames / 30, 8s, 15s)`. Longer lock-ins are sped up further, so a 25-minute session gives about 10 seconds and 3 hours gives 15.

### How it's built (same native module)
- **Capture:** `AVCaptureSession` (front camera, 720×960 centre crop) → `AVCaptureVideoDataOutput`. Keep 1 frame every 5 seconds → `AVAssetWriter` H.264 at ~1 Mbps, with frame *i* timestamped *i*/30 s. The file on disk is already a timelapse, about 1 MB per 25-minute session. One segment file per session. `UIApplication.isIdleTimerDisabled = true` while filming.
- **Upload:** `timelapses/{session_id}/{user_id}/clip.mp4` to Supabase Storage after each session (resumable, retried on next app open).
- **Compose (on device):** download the participants' clips (signed URLs) and build an `AVMutableComposition` with one track per person. Join each person's segments and retime them to the target length. Use `AVMutableVideoCompositionLayerInstruction` transforms for tile placement (aspect-fill crop). Freeze-frames come from stretching each track's last frame with `scaleTimeRange`. Overlays use `AVVideoCompositionCoreAnimationTool` CALayers:
  - names, goals, ticks and the end card are text layers with fade/slide animations
  - the running clock is a `CAKeyframeAnimation` on `contents` across about 60 pre-rendered clock images
  - Export with `AVAssetExportSession` (H.264 1080×1920).
- **Why on-device:** no video servers, no cost per recap, works on any phone that films, and raw clips never pass through anything except the group's own storage.

### Privacy and consent
- Off by default. Filming happens only after the person turns on "Film my timelapse" for that session.
- Clips are readable **only by participants of that session** (storage RLS). They are **deleted 7 days after the session** (pg_cron) unless the owner saves them.
- A recap only includes people who filmed **and** left "Include me in group recaps" on (profile setting, default on once you've filmed). Turning it off pulls your clip from any recap not yet exported.
- The camera is never on outside Film mode, and the green camera indicator always shows. Nothing is analysed, recognised or uploaded except the timelapse file itself.

### Data (migration for the app session to adopt)
```sql
-- a "lock-in" = a chain of back-to-back sessions in a room; the recap covers the chain
alter table public.focus_sessions add column lockin_id uuid not null default gen_random_uuid();
-- start_session: new lockin_id unless the room's previous session ended < break_seconds + 2 min ago,
-- in which case it copies that session's lockin_id.

alter table public.focus_participants
  add column film_opt_in boolean not null default false,
  add column clip_path text,              -- timelapses/{session}/{user}/clip.mp4 once uploaded
  add column clip_frames integer,
  add column lock_broken_at timestamptz;

alter table public.profiles add column recap_opt_in boolean not null default true;

create table public.recaps (
  id uuid primary key default gen_random_uuid(),
  lockin_id uuid not null,
  room_id uuid references public.rooms (id) on delete cascade,
  created_by uuid not null references public.profiles (id) on delete cascade,
  people integer not null,
  focus_seconds integer not null,
  shared_to text,                          -- 'photos' | 'share_sheet' (analytics only)
  created_at timestamptz not null default now()
);

-- RPCs: set_film_opt_in(p_session, p_on), register_clip(p_session, p_path, p_frames),
--       recap_manifest(p_lockin) -> participants with clip paths, names, goals, completed_goal,
--       focus totals, filtered by film_opt_in AND recap_opt_in; caller must be a participant.
--       log_recap(p_lockin, p_people, p_shared_to)
-- Storage: private bucket 'timelapses' (video/mp4, 50 MB cap); insert only into own
--          {session}/{auth.uid()}/clip.mp4 when a participant with film_opt_in; select for participants
--          of that session. pg_cron daily: delete objects + clear clip_path older than 7 days.
-- Analytics: recap_created, recap_shared (feeds the viral-loop metric).
```

**Points:** none for posting (no incentive to spam). A recap's end card shows a small "made with Rally" mark, and that is the growth loop.

---

## Who builds what
- **Native module `app/modules/rally-focus/`** (lock, extensions, capture, compositor, config plugin): written as a separate folder so it doesn't collide with the main app work.
- **Main app session** (owns `app/src`, `supabase/`): the migration above, RPCs, storage policies, room-screen wiring (Film mode, Make our recap screen, emergency unlock), and points rule changes.
- Site copy (`docs/index.html`, "A promise to your friends, not a lock") gets updated when the lock ships.

## Testing
- Unit tests (vitest): grid layout maths, length and speed-up calculation, lock-in chaining rule, caption defaults.
- pgTAP: clip RLS (non-participants can't read; can't upload for someone else), recap_manifest filters opted-out people, lock_broken removes the +15.
- On device (EAS development build, needs the entitlement on your Apple account):
  - Lock: start a 15-minute session and confirm other apps show the shield. Force-quit Rally and confirm apps unlock at `ends_at`.
  - Recap: two phones run a session, both film, make the recap, check the grid and ending.
