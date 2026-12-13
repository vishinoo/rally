# Rally challenges with points at stake

Rally's challenge loop, with virtual points on the line:

1. Create a challenge.
2. Invite friends.
3. Everyone commits to the goal and the same stake.
4. Do the work.
5. Rally works out who succeeded.
6. Winners gain the stake; everyone else loses it.

No real money, no deposits, no withdrawals, and no paid features for now. Implemented by migration
`20261212000700_stakes.sql`.

## Rules

**Fixed scoring, not a pool.** Each challenge has one stake (`reward_points`, 0–1000), and `at_stake` is true for new challenges.
- Success: **+stake**, recorded as `challenge_completed`, the reason the leaderboard already counts.
- Failure: **−stake**, recorded as `challenge_lost`.

Everyone can succeed, and everyone can fail. A stake of 0 is a friendly challenge with no points either way.

**You can only stake points you have.** Available points are your balance minus the stakes of open challenges you've accepted. Accepting, joining or creating a challenge checks this first. Losing takes at most your balance, so a balance never goes negative.

**Starter points.** Every account starts with **100 points** (reason `starter`), so a new user can join their first challenge. Starter points don't count toward leaderboards; only points you earn do.

**Measurable conditions only.**

| Kind | Metric | Example | How it's settled |
|---|---|---|---|
| Total focus time | `focus_minutes` | Study 15 hours this week | Server-measured. You win **the moment you reach it**; you lose at the deadline if you haven't. |
| Daily focus | `daily_minutes` | 2 hours every day for a week | Server-measured, one check per local day. Settled at the deadline: every day must hit the target. |
| Sessions | `sessions` | 10 focus sessions | Server-measured; you win when you reach it. |
| Streak | `streak_days` | 7-day streak | Server-measured; you win when you reach it. |
| Counted | `count` + `unit` | Read 100 pages, attend 5 lectures, work out 4 times | You log progress. At the target, you submit with the challenge's proof: self, written, photo, or a group vote. |
| Done by deadline | `manual` | Finish the assignment by Friday | You submit proof: self, written, photo, or a group vote. |

**Formats.**
- **Everyone who hits it wins** (`group`, or `individual` when it's just you).
- **First to finish wins** (`head_to_head`): the first person to succeed gains the stake, and everyone else loses theirs as soon as that happens.

**Deadline and grace period.**
- At the deadline, measured challenges settle straight away.
- For proof challenges, an accepted participant with no approved proof loses. If their proof is still waiting for votes, they get **48 hours** of grace.
- When the grace period ends, a waiting submission is approved if it has more approvals than rejections; otherwise it's rejected and counts as a loss.
- People who never accepted are not affected.
- A cancelled challenge settles nothing. The creator can only cancel before anyone has completed it, which was already the rule.

**When settlement runs.** A cron job runs every 5 minutes, and opening a challenge also runs it (`refresh_challenge`). Settling a participant can only happen once: it only acts on status `accepted`.

## Record (reputation)

- Each profile tracks `challenges_completed` and the new `challenges_failed`.
- **Win rate** = completed / (completed + failed).
- **Rank** = your position on the all-time friends leaderboard.
- **Best streak** uses `longest_streak`, which already existed.
- All of this shows on your profile and on friends' profiles.
- Each participant row stores `points_delta`, so a challenge can show "+100" or "−100" next to each person.

## Categories

- Study is the launch domain.
- Fitness, lifestyle, growth and social categories exist as data with templates. Challenge creation opens on Study; the other domains are one tap away.
- They use counted or manual metrics with proof, because nothing measures them automatically yet.

## Session history

- `my_session_history(p_before, p_limit)` returns your finished sessions, newest first, 50 at a time.
- It is a SECURITY DEFINER function so sessions in rooms you have since left still show.
- The app groups them by day on the History screen (Me → Session history).

## Not built (on purpose)

- Separate XP, competitive points and reputation balances. There's one balance plus a win/loss record, as planned.
- Any payment, premium tier or paywall. Everything is free.
