import { describe, expect, it } from 'vitest';
import { POINTS, rankRows, sessionCounts, sessionPoints, streakPoints } from '../points';

describe('session points', () => {
  it('counts a session only when present for at least half', () => {
    expect(sessionCounts(750, 1500)).toBe(true);
    expect(sessionCounts(749, 1500)).toBe(false);
  });
  it('adds goal and phone-away rewards', () => {
    const full = sessionPoints({ focusedSeconds: 1500, durationSeconds: 1500, completedGoal: true, phoneAwayCommitted: true, phoneAwayKept: true });
    expect(full).toBe(POINTS.sessionCompleted + POINTS.goalConfirmed + POINTS.phoneAwayKept);
  });
  it('does not reward phone-away kept without a commitment, or idle time', () => {
    expect(sessionPoints({ focusedSeconds: 100, durationSeconds: 1500, completedGoal: false, phoneAwayCommitted: false, phoneAwayKept: true })).toBe(0);
  });
  it('gives the weekly streak bonus on every 7th day', () => {
    expect(streakPoints(1)).toBe(5);
    expect(streakPoints(7)).toBe(55);
    expect(streakPoints(14)).toBe(55);
    expect(streakPoints(0)).toBe(0);
  });
});

describe('leaderboard ranking', () => {
  it('orders by points, then sessions, then focus time, with shared ranks for ties', () => {
    const ranked = rankRows([
      { user_id: 'a', points: 100, sessions: 3, focus_seconds: 100 },
      { user_id: 'b', points: 200, sessions: 1, focus_seconds: 100 },
      { user_id: 'c', points: 100, sessions: 4, focus_seconds: 10 },
      { user_id: 'd', points: 100, sessions: 3, focus_seconds: 100 },
    ]);
    expect(ranked.map((r) => [r.user_id, r.rank])).toEqual([['b', 1], ['c', 2], ['a', 3], ['d', 3]]);
  });
});
