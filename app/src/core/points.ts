/**
 * Points rules, mirrored from the server (supabase/migrations/*_functions.sql).
 * The server is authoritative; this module exists to explain the rules in
 * the UI and to rank demo data with the same comparator. Points have no
 * monetary value.
 */

export const POINTS = {
  sessionCompleted: 20,
  goalConfirmed: 30,
  phoneAwayKept: 15,
  streakDay: 5,
  streakWeekBonus: 50,
} as const;

/** A session counts when the participant was present for at least half of it. */
export function sessionCounts(focusedSeconds: number, durationSeconds: number): boolean {
  return focusedSeconds >= Math.floor(durationSeconds / 2);
}

export interface SessionReport {
  focusedSeconds: number;
  durationSeconds: number;
  completedGoal: boolean;
  phoneAwayCommitted: boolean;
  phoneAwayKept: boolean;
}

/** Points earned from one session report (excluding streak bonuses). */
export function sessionPoints(r: SessionReport): number {
  let total = 0;
  if (sessionCounts(r.focusedSeconds, r.durationSeconds)) total += POINTS.sessionCompleted;
  if (r.completedGoal) total += POINTS.goalConfirmed;
  if (r.phoneAwayCommitted && r.phoneAwayKept) total += POINTS.phoneAwayKept;
  return total;
}

/** Streak points for reaching `streak` consecutive days on a new day. */
export function streakPoints(streak: number): number {
  if (streak <= 0) return 0;
  return POINTS.streakDay + (streak % 7 === 0 ? POINTS.streakWeekBonus : 0);
}

export interface RankRow {
  user_id: string;
  points: number;
  sessions: number;
  focus_seconds: number;
}

/** Same ordering as public.leaderboard(): points, then sessions, then focus time. Ties share a rank. */
export function rankRows<T extends RankRow>(rows: T[]): (T & { rank: number })[] {
  const sorted = [...rows].sort(
    (a, b) => b.points - a.points || b.sessions - a.sessions || b.focus_seconds - a.focus_seconds,
  );
  let rank = 0;
  let prev: T | undefined;
  return sorted.map((row, i) => {
    if (!prev || prev.points !== row.points || prev.sessions !== row.sessions || prev.focus_seconds !== row.focus_seconds) {
      rank = i + 1;
    }
    prev = row;
    return { ...row, rank };
  });
}

export const POINTS_EXPLAINER = [
  `Finished focus session +${POINTS.sessionCompleted} (present for at least half of it)`,
  `Goal confirmed +${POINTS.goalConfirmed}`,
  `Phone kept away +${POINTS.phoneAwayKept}`,
  `New study day +${POINTS.streakDay}, and +${POINTS.streakWeekBonus} every 7 days in a row`,
  'Everyone starts with 100 points to put at stake',
  'Win a challenge: + the points at stake. Miss it: − the points at stake (never below 0)',
  'Time in a room without finishing a session earns nothing.',
  'Points have no cash value.',
];
