import { describe, expect, it } from 'vitest';
import { clockOffsetMs, focusProgress, formatClock, formatDuration, phaseOf, remainingMs, type SessionTimes } from '../timer';

const T0 = Date.parse('2026-12-12T20:00:00.000Z');
const session = (over: Partial<SessionTimes> = {}): SessionTimes => ({
  status: 'active',
  starts_at: new Date(T0).toISOString(),
  ends_at: new Date(T0 + 25 * 60_000).toISOString(),
  break_ends_at: new Date(T0 + 30 * 60_000).toISOString(),
  duration_seconds: 1500,
  ...over,
});

describe('clock sync', () => {
  it('estimates the server offset from a round trip midpoint', () => {
    // device clock is 3s behind the server; request took 200ms
    const offset = clockOffsetMs(new Date(T0 + 3_100).toISOString(), T0, T0 + 200);
    expect(offset).toBe(3_000);
  });
  it('ignores an unparseable server time', () => {
    expect(clockOffsetMs('nope', T0, T0 + 10)).toBe(0);
  });
});

describe('session phase is derived only from authoritative timestamps', () => {
  it('two devices with different clocks show the same countdown once offsets are applied', () => {
    const s = session();
    const serverMoment = T0 + 6 * 60_000 + 18_000;
    const fastDevice = serverMoment + 90_000; // 90s ahead
    const slowDevice = serverMoment - 45_000; // 45s behind
    const a = remainingMs(s, fastDevice + -90_000);
    const b = remainingMs(s, slowDevice + 45_000);
    expect(formatClock(a)).toBe('18:42');
    expect(formatClock(b)).toBe('18:42');
  });
  it('someone joining halfway sees the remaining time, not a fresh timer', () => {
    expect(formatClock(remainingMs(session(), T0 + 12.5 * 60_000))).toBe('12:30');
  });
  it('flips to break exactly at ends_at even if the server row still says active', () => {
    expect(phaseOf(session(), T0 + 25 * 60_000 - 1)).toBe('focus');
    expect(phaseOf(session(), T0 + 25 * 60_000)).toBe('break');
    expect(formatClock(remainingMs(session(), T0 + 26 * 60_000))).toBe('04:00');
  });
  it('is done after the break, or when cancelled/completed', () => {
    expect(phaseOf(session(), T0 + 31 * 60_000)).toBe('done');
    expect(phaseOf(session({ status: 'cancelled' }), T0)).toBe('done');
    expect(phaseOf(session({ status: 'completed' }), T0 + 60_000)).toBe('done');
    expect(remainingMs(session({ status: 'completed' }), T0)).toBe(0);
  });
  it('reports focus progress', () => {
    expect(focusProgress(session(), T0)).toBe(0);
    expect(focusProgress(session(), T0 + 12.5 * 60_000)).toBeCloseTo(0.5);
    expect(focusProgress(session(), T0 + 99 * 60_000)).toBe(1);
  });
});

describe('formatting', () => {
  it('formats clocks and durations', () => {
    expect(formatClock(25 * 60_000)).toBe('25:00');
    expect(formatClock(90 * 60_000)).toBe('1:30:00');
    expect(formatClock(400)).toBe('00:01');
    expect(formatClock(-5)).toBe('00:00');
    expect(formatDuration(6000)).toBe('1h 40m');
    expect(formatDuration(1500)).toBe('25m');
    expect(formatDuration(7200)).toBe('2h');
  });
});
