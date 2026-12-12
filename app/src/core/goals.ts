/**
 * Goal and lock rules shared by the screens. The server is authoritative; these mirror
 * supabase/migrations/20261212000600_goals_and_blocking.sql so the UI can explain
 * what will happen before it does. Design: specs/goals-and-blocking.md.
 */
import { formatDuration } from './timer';

export type GoalStatus = 'self' | 'pending' | 'confirmed' | 'disputed' | 'unverified';
export type LockPolicy = 'any' | 'strict';
export type GoalConfirmation = 'peer' | 'self';
export type LockMode = 'block' | 'allow';
export type LockScope = 'blocklist' | 'allowlist';

/** Confirmations needed: half of the others in the session (rounded up), at least 1, at most 3. */
export function goalThreshold(others: number): number {
  return Math.min(3, Math.max(1, Math.ceil(Math.max(0, others) / 2)));
}

export const GOAL_POINTS: Record<GoalStatus, number> = {
  confirmed: 30,
  unverified: 15,
  self: 10,
  pending: 0,
  disputed: 0,
};

/** Hours a claim stays open for confirmation after the session's focus period ends. */
export const CONFIRM_WINDOW_HOURS = 12;

/** Whether "Yes, I finished" will need the room to confirm it. */
export function needsPeerConfirmation(opts: { inRoom: boolean; othersInSession: number; confirmation: GoalConfirmation }): boolean {
  return opts.inRoom && opts.othersInSession > 0 && opts.confirmation === 'peer';
}

export function goalStatusLabel(status: GoalStatus | null | undefined): string {
  switch (status) {
    case 'confirmed': return 'Confirmed by the room';
    case 'pending': return 'Waiting for the room';
    case 'disputed': return 'Not confirmed';
    case 'unverified': return 'Finished · unconfirmed';
    case 'self': return 'Finished';
    default: return '';
  }
}

/** True when a goal counts as finished (shown with a check). */
export function goalCounts(status: GoalStatus | null | undefined): boolean {
  return status === 'confirmed' || status === 'self' || status === 'unverified';
}

/** A strict room always locks everything except allowed apps; otherwise the device's preference. */
export function lockModeFor(policy: LockPolicy | null | undefined, preferred: LockMode): LockMode {
  return policy === 'strict' ? 'allow' : preferred;
}

export function lockScope(mode: LockMode): LockScope {
  return mode === 'block' ? 'blocklist' : 'allowlist';
}

export function selectionTotal(c: { apps: number; categories: number; webDomains: number }): number {
  return c.apps + c.categories + c.webDomains;
}

/** "3 apps, 1 category, 2 sites" (empty parts omitted), or "Nothing picked yet". */
export function selectionSummary(c: { apps: number; categories: number; webDomains: number }): string {
  const parts = [
    c.apps ? `${c.apps} ${c.apps === 1 ? 'app' : 'apps'}` : '',
    c.categories ? `${c.categories} ${c.categories === 1 ? 'category' : 'categories'}` : '',
    c.webDomains ? `${c.webDomains} ${c.webDomains === 1 ? 'site' : 'sites'}` : '',
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : 'Nothing picked yet';
}

/** What the room sees about someone's lock. */
export function lockLabel(p: { mode: 'screen_time' | 'honor' | null; scope?: string | null; blocked?: number | null }): string {
  if (p.mode === 'honor') return 'Phone down';
  if (p.mode !== 'screen_time') return '';
  if (p.scope === 'allowlist') return 'Everything locked';
  if (p.blocked) return `${p.blocked} ${p.blocked === 1 ? 'app' : 'apps'} locked`;
  return 'Apps locked';
}

export interface WeekProgress {
  fraction: number;
  label: string;
  done: boolean;
}

/** Progress toward a weekly target in minutes. Without a target, just the time so far. */
export function weekProgress(minutes: number, targetMinutes: number | null | undefined): WeekProgress {
  const m = Math.max(0, Math.floor(minutes));
  if (!targetMinutes) return { fraction: 0, label: `${formatDuration(m * 60)} this week`, done: false };
  return {
    fraction: Math.min(1, m / targetMinutes),
    label: `${formatDuration(m * 60)} of ${formatDuration(targetMinutes * 60)}`,
    done: m >= targetMinutes,
  };
}

/** Weekly targets are whole hours, 1–168 (the database stores minutes, 60–10080). */
export function hoursToTargetMinutes(hours: number): number | null {
  if (!Number.isFinite(hours) || hours <= 0) return null;
  return Math.min(168, Math.max(1, Math.round(hours))) * 60;
}
