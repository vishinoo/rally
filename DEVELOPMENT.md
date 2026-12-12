# Developing and deploying Rally

Rally has three parts:

| Path | What it is |
|---|---|
| `app/` | The iPhone app (Expo SDK 58, React Native, expo-router, TypeScript) |
| `supabase/` | Database schema, row level security, RPCs, cron jobs, pgTAP tests and Edge Functions |
| `web/` | A small Next.js site for Vercel: invite and friend links, password reset, admin analytics, universal-link file |

`docs/` is the separate GitHub Pages marketing site. `BUILD_SPEC.md` is the full spec, and `specs/timelapse-and-lock.md` covers phone lock and recaps.

## 1. Local backend

You need Docker (or colima) and Node 20+.

```bash
npx supabase start          # Postgres, Auth, Storage, Realtime on localhost
npx supabase db reset       # apply every migration
npx supabase test db        # 84 pgTAP tests: journey, security/RLS, challenges, lock & recap
```

`npx supabase status` prints the local URL and anon key. `supabase/.temp/` holds local secrets and is gitignored.

## 2. The app

```bash
cd app
cp .env.example .env.local  # fill in the URL (use your Mac's LAN IP so a phone can reach it) and anon key
npm install
npm test                    # unit tests (timer sync, points, schemas, recap layout)
npm run typecheck
npx expo lint
```

The app uses native code: Screen Time lock, camera timelapse and Sign in with Apple. Those don't run in Expo Go, so you need a development build, made in the cloud with EAS:

```bash
npx eas-cli@latest login
npx eas-cli@latest init                     # done: project @vishnukrish/rally is linked in app.json
npx eas-cli@latest device:create            # once per iPhone: open the link on the phone, install the profile
npx eas-cli@latest build --profile development --platform ios   # log in to Apple when asked, say yes to creating credentials
npx expo start --dev-client
```

When the build finishes, open its link on the iPhone to install it. On iOS 16 and later, turn on Settings → Privacy & Security → Developer Mode first. Start `npx supabase start` and `npx expo start --dev-client` on the Mac, keep the phone on the same Wi-Fi, and open Rally.

Before the first iOS build, set these:

- **Apple Team ID:** add `ios.appleTeamId` to `app.json` before building with the Screen Time extensions (in `app/targets/`). Builds with `RALLY_SCREEN_TIME=off` don't need it.
- **Sign in with Apple:** turn on the capability for `app.rally.ios` in the Apple Developer portal. In Supabase, go to Auth → Providers → Apple and add `app.rally.ios` as a client ID. The app signs in with the native Apple sheet, and `signInWithIdToken` checks the token on the server.
- **Family Controls (phone lock):** EAS installs `development` and `preview` builds with an ad hoc profile, and an ad hoc profile can only include Family Controls once Apple grants the *distribution* entitlement. Until then those two profiles set `RALLY_SCREEN_TIME=off` (in `eas.json`), and `app.config.js` then builds without the entitlement and without the two extensions. The lock shows as unavailable, and "Phone down" works on the honor system with no points. After Apple grants the entitlement for the app and both extensions, remove that `env` line from `eas.json`. The other way to test the lock sooner is a build from Xcode with development signing.
- **App group:** `group.app.rally.ios`, registered for the app and both extensions.

## 3. Hosted Supabase

1. Create a project, then `npx supabase link --project-ref <ref>` and `npx supabase db push`.
2. Auth → URL configuration: set the Site URL to your web domain and add `rally://`, `rally://reset-password` and `https://<web domain>/reset-password` as redirect URLs.
3. Turn on the Apple provider (see above). Email sign-in works out of the box. Set up custom SMTP before launch, because the built-in sender is rate-limited.
4. Check that both cron jobs exist under Database → Cron: `close_due_sessions` (every 15 s) and `expire_challenges` (every 10 min). The migration creates them.

### Edge Functions

These run with the service role key, which Supabase injects into Edge Functions. It never ships in the app or the website.

```bash
npx supabase secrets set PUSH_WEBHOOK_SECRET=<random> CRON_SECRET=<random>
npx supabase functions deploy send-push --no-verify-jwt
npx supabase functions deploy cleanup-timelapses --no-verify-jwt
```

- **Push:** go to Database → Webhooks and add a webhook for INSERT on `public.notifications`. It should POST to `/functions/v1/send-push` with the header `x-webhook-secret: <PUSH_WEBHOOK_SECRET>`. Push also needs the EAS projectId (step 2) and APNs credentials, which EAS sets up on the first build. In-app notifications work through Realtime even without push.
- **Timelapse cleanup:** schedule one POST a day to `/functions/v1/cleanup-timelapses` with the header `x-cron-secret: <CRON_SECRET>`, for example with pg_cron and pg_net. It deletes clips older than 7 days.

## 4. Web on Vercel

```bash
cd web
cp .env.example .env.local && npm install && npm run dev
```

To deploy, import the repo in Vercel and set **Root Directory = `web`**. Add these environment variables:

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Hosted project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Hosted anon key (public by design) |
| `APPLE_TEAM_ID` | Your Team ID, for `/.well-known/apple-app-site-association` |
| `NEXT_PUBLIC_APP_STORE_URL` | Optional, once the app is listed |

Next, point your domain at Vercel and set `EXPO_PUBLIC_SITE_URL` to the same domain. The app's `associatedDomains` (`applinks:rally.app` in `app.json`) must match that domain. To make a user an admin for `/admin/analytics`, run `update profiles set is_admin = true where username = '…'` in the SQL editor.

## Status

### Done and checked

- **Database:** schema, RLS on every table, column-level grants, and SECURITY DEFINER RPCs with internal helpers locked down. There are 84 passing pgTAP tests. They cover the full study journey, cross-user access attempts, challenges and voting, and the lock/recap rules.
- **Sessions:** server-authoritative sessions. Cron closes sessions that end, the client syncs its clock offset, and points go into an append-only ledger with each award paid exactly once.
- **App screens:** every screen is built.
  - Welcome, email and Apple sign-in, password reset, and onboarding.
  - Home, rooms (create, join by link or code, browse public rooms, settings and moderation), live room, and solo focus.
  - Challenges (create, accept, proof by photo or text, voting) and the leaderboard.
  - Profile and edit profile, friends, notifications, and the recap builder.
  - Demo mode, which uses fictional local data only and is labelled throughout.
- **App checks:** typecheck and lint are clean (two warnings that react-hook-form can't be compiled by React Compiler), 36 unit tests pass, and the iOS JS bundle builds (`expo export`).
- **Web:** builds. I smoke-tested it against the local database: the invite preview, the bad-invite page, the friend link, the apple-app-site-association JSON, the reset page and the admin page.

### Not done or not verified

- **Never run on a device or simulator.** There is no Xcode on the build machine. The native Screen Time lock, camera timelapse, recap composer, Sign in with Apple and push need a real iPhone with a development build.
- **Family Controls distribution entitlement:** needs Apple's approval before TestFlight or the App Store.
- **Push delivery:** needs the EAS projectId, the database webhook and APNs. The Edge Functions are written but have not been deployed or run, and Deno isn't installed here to typecheck them.
- **Ambient sound** in rooms is not built.
- **Scheduled (future) sessions** are not built. Sessions start when someone presses Start.
- **Friend links opened while signed out** go to sign-in and don't return to the profile afterwards. Room invites do return, because they're saved through sign-up.
- **App Store listing, privacy policy and terms pages** are not written.
