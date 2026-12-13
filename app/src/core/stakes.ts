/**
 * Challenge stakes and progress, mirrored from the server
 * (supabase/migrations/20261212000700_stakes.sql). The server decides who
 * wins and moves the points; this module only formats and builds inputs.
 * Points are virtual and have no cash value.
 */

export type Metric = 'manual' | 'focus_minutes' | 'sessions' | 'streak_days' | 'daily_minutes' | 'count';

export const STAKE_OPTIONS = [0, 25, 50, 100, 200] as const;
export const STARTER_POINTS = 100;

/** Metrics Rally measures itself: no proof, can't be faked. */
export function isMeasured(m: Metric): boolean {
  return m === 'focus_minutes' || m === 'sessions' || m === 'streak_days' || m === 'daily_minutes';
}

/** Metrics the creator enters in hours but the server stores in minutes. */
export function entersHours(m: Metric): boolean {
  return m === 'focus_minutes' || m === 'daily_minutes';
}

/** UI target (hours for time metrics) → server target. */
export function toServerTarget(m: Metric, uiTarget: number | undefined): number | null {
  if (m === 'manual' || uiTarget == null || !Number.isFinite(uiTarget) || uiTarget <= 0) return null;
  return entersHours(m) ? Math.round(uiTarget * 60) : uiTarget;
}

/** Server target → UI target. */
export function fromServerTarget(m: Metric, target: number | null | undefined): number | undefined {
  if (target == null) return undefined;
  return entersHours(m) ? target / 60 : target;
}

function trim(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '');
}

function plural(n: number, one: string, many = `${one}s`): string {
  return n === 1 ? one : many;
}

/**
 * "12 / 15 hrs", "3 / 5 sessions", "40 / 100 pages", "2 / 7 days".
 * For daily challenges progress and required are both days hit/required.
 */
export function progressLabel(m: Metric, progress: number | null | undefined, required: number | null | undefined, unit?: string | null): string {
  const p = Math.max(0, Number(progress ?? 0));
  const r = Number(required ?? 0);
  switch (m) {
    case 'focus_minutes': {
      const ph = p / 60;
      const rh = r / 60;
      return `${trim(Math.floor(ph * 10) / 10)} / ${trim(rh)} ${plural(rh, 'hr', 'hrs')}`;
    }
    case 'daily_minutes':
      return `${trim(p)} / ${trim(r)} ${plural(r, 'day')}`;
    case 'sessions':
      return `${trim(p)} / ${trim(r)} ${plural(r, 'session')}`;
    case 'streak_days':
      return `${trim(p)} / ${trim(r)} ${plural(r, 'day')} in a row`;
    case 'count':
      return `${trim(p)} / ${trim(r)} ${unit || ''}`.trim();
    default:
      return '';
  }
}

/** The target in plain words, e.g. "Study 15 hours", "2 hours every day", "Read 100 pages". */
export function targetLabel(m: Metric, target: number | null | undefined, unit?: string | null): string {
  const t = Number(target ?? 0);
  switch (m) {
    case 'focus_minutes': return `${trim(t / 60)} ${plural(t / 60, 'hour')} of focus`;
    case 'daily_minutes': return `${trim(t / 60)} ${plural(t / 60, 'hour')} every day`;
    case 'sessions': return `${trim(t)} focus ${plural(t, 'session')}`;
    case 'streak_days': return `${trim(t)}-day streak`;
    case 'count': return `${trim(t)} ${unit || ''}`.trim();
    default: return 'Finish it and show proof';
  }
}

export function fraction(progress: number | null | undefined, required: number | null | undefined): number {
  const r = Number(required ?? 0);
  if (r <= 0) return 0;
  return Math.max(0, Math.min(1, Number(progress ?? 0) / r));
}

/** "+100", "−100", "0". */
export function signedPoints(n: number | null | undefined): string {
  const v = Number(n ?? 0);
  if (v > 0) return `+${v}`;
  if (v < 0) return `−${Math.abs(v)}`;
  return '0';
}

export function winRate(won: number, lost: number): number | null {
  const total = won + lost;
  return total === 0 ? null : Math.round((won / total) * 100);
}

export type Duration = 1 | 3 | 7 | 14 | 30 | 'sunday';
export const DURATIONS: { value: Duration; label: string }[] = [
  { value: 1, label: 'Today' },
  { value: 'sunday', label: 'Until Sunday' },
  { value: 3, label: '3 days' },
  { value: 7, label: '1 week' },
  { value: 14, label: '2 weeks' },
  { value: 30, label: '30 days' },
];

/**
 * Deadline for a duration, ending at local midnight so daily challenges line up with days.
 * 1 = end of today; 'sunday' = end of the coming Sunday (or today, if it's Sunday).
 */
export function deadlineFor(d: Duration, now: Date): Date {
  const end = new Date(now);
  end.setHours(24, 0, 0, 0); // next local midnight
  if (d === 'sunday') {
    const toSunday = (7 - now.getDay()) % 7;
    end.setDate(end.getDate() + toSunday);
    return end;
  }
  end.setDate(end.getDate() + (d - 1));
  return end;
}

export interface StakeSummary {
  total: number;
  available: number;
  at_stake: number;
  won: number;
  lost: number;
}

/** Why a stake can't be placed, or null. */
export function stakeProblem(stake: number, available: number | undefined): string | null {
  if (stake <= 0 || available == null) return null;
  if (stake > available) return `You have ${available} points free. Lower the stake or finish a challenge first.`;
  return null;
}
