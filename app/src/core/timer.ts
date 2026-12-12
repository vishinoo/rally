/**
 * Session timing. The server is the source of truth: sessions carry
 * starts_at / ends_at / break_ends_at set by Postgres now(). The client only
 * estimates its offset from the server clock and derives what to display.
 * A local interval is used to re-render, never to decide that time is up.
 */

export type SessionStatus = 'active' | 'break' | 'completed' | 'cancelled';

export interface SessionTimes {
  status: SessionStatus;
  starts_at: string;
  ends_at: string;
  break_ends_at: string;
  duration_seconds: number;
}

export type Phase = 'focus' | 'break' | 'done';

/**
 * Estimate (server clock − device clock) from one round trip. Assumes the
 * server stamped `serverNowIso` halfway through the request (NTP-style).
 */
export function clockOffsetMs(serverNowIso: string, requestStartedAt: number, responseReceivedAt: number): number {
  const server = Date.parse(serverNowIso);
  if (Number.isNaN(server)) return 0;
  const midpoint = requestStartedAt + (responseReceivedAt - requestStartedAt) / 2;
  return server - midpoint;
}

/** Current server time estimate. */
export function serverNow(deviceNow: number, offsetMs: number): number {
  return deviceNow + offsetMs;
}

/**
 * Phase from timestamps alone. A status of 'cancelled'/'completed' wins;
 * otherwise compare with the estimated server time so the UI flips to break
 * the moment ends_at passes, even before the server's cron confirms it.
 */
export function phaseOf(s: SessionTimes, nowMs: number): Phase {
  if (s.status === 'cancelled' || s.status === 'completed') return 'done';
  const ends = Date.parse(s.ends_at);
  const breakEnds = Date.parse(s.break_ends_at);
  if (nowMs < ends) return 'focus';
  if (nowMs < breakEnds) return 'break';
  return 'done';
}

/** Milliseconds left in the current phase (0 when done). */
export function remainingMs(s: SessionTimes, nowMs: number): number {
  const phase = phaseOf(s, nowMs);
  if (phase === 'focus') return Math.max(0, Date.parse(s.ends_at) - nowMs);
  if (phase === 'break') return Math.max(0, Date.parse(s.break_ends_at) - nowMs);
  return 0;
}

/** 0..1 progress through the focus period. */
export function focusProgress(s: SessionTimes, nowMs: number): number {
  const start = Date.parse(s.starts_at);
  const end = Date.parse(s.ends_at);
  if (end <= start) return 1;
  return Math.min(1, Math.max(0, (nowMs - start) / (end - start)));
}

/** "18:42", or "1:05:09" past an hour. Rounds up so 0:00 shows only at the end. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** "1h 40m", "25m", "0m". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  return `${m}m`;
}

export const DURATION_PRESETS = [
  { label: '25 min', seconds: 25 * 60 },
  { label: '50 min', seconds: 50 * 60 },
  { label: '90 min', seconds: 90 * 60 },
] as const;

export const MIN_CUSTOM_MINUTES = 1;
export const MAX_CUSTOM_MINUTES = 240;
