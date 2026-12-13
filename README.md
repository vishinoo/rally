# Rally

**Study with your friends, and actually get work done.**

Rally is an iPhone app for studying in groups. Everyone joins a room, sets a goal, and works to one shared timer with their phone away. You earn points for finishing what you said you would, and you talk on the breaks.

**Site:** https://vishinoo.github.io/rally/

![Rally landing page](docs/screenshots/landing.png)

## Why I built it

Whenever I sat down to study with friends, we'd mostly end up talking. We'd open our laptops, catch up, and hours later realise not much had been done. Studying together was supposed to help, but for us it usually made things worse.

I still wanted to study with my friends. I just wanted us to actually get work done. Rally gives friends a reason to keep each other on task: a shared timer, goals everyone can see, phones away, and a leaderboard. The company stays and the chatting waits for the break.

## How it works

1. **Open a room.** Make a private room and share one link.
2. **Say what you're working on.** Everyone sets a goal for the session, so the group can see it.
3. **Focus on one clock.** One countdown for 25, 50 or 90 minutes. Phones go away. Breaks happen together.
4. **Check in, and your room confirms it.** Say you finished, and the people who were in the session confirm it. A confirmed goal earns 30 points, a solo check-in 10. Focus time and phone locks are measured by the server, never self-reported. Set a weekly hours target for yourself or the whole room. Challenges put points at stake: everyone starts with 100, a win adds the stake and a miss takes it away. Study goals are measured from finished sessions; other goals use counts, proof or a group vote. Points are virtual and have no cash value.
5. **Post the recap.** Every lock-in ends with a split-screen timelapse of everyone in the room, hours compressed into about 15 seconds, ending on each person's finished goal. It's built on your phone and ready for TikTok.

**Phone Away is a real lock.** During a session, Rally uses Apple's Screen Time API to block apps until the session ends, even if Rally is closed. Block just your list (Instagram, TikTok, YouTube) or go Strict and block everything except the apps you allow. Rooms can require Strict. Calls always work, and an emergency unlock exists, but the room sees it. Design notes: [specs/goals-and-blocking.md](specs/goals-and-blocking.md).

## Screens

These are design prototypes with made-up people. Every screen is clickable on the [site](https://vishinoo.github.io/rally/#screens).

| Welcome | Home | Live room |
|---|---|---|
| ![Welcome](docs/screenshots/signin.png) | ![Home](docs/screenshots/home.png) | ![Live room](docs/screenshots/room.png) |
| **Challenges** | **Leaderboard** | **Profile** |
| ![Challenges](docs/screenshots/challenges.png) | ![Leaderboard](docs/screenshots/leaderboard.png) | ![Profile](docs/screenshots/profile.png) |

## What's in this repo

| Path | What it is |
|---|---|
| `docs/` | The GitHub Pages site: landing page, clickable screens and screenshots |
| `docs/screens/dc-lite.js` | A small renderer that runs the screen prototypes as plain static pages |
| `design/` | The original design files the site was built from |
| `app/` | The iPhone app (Expo + React Native) |
| `supabase/` | Database schema, security rules, server logic, tests and Edge Functions |
| `web/` | Invite links, password reset and admin analytics (Next.js on Vercel) |

**Status:** the app is built but hasn't been tested on an iPhone yet. See [DEVELOPMENT.md](DEVELOPMENT.md) for setup, deployment, and a list of what's done and what isn't.
