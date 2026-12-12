import { describe, expect, it } from 'vitest';

import {
  goalCounts,
  goalThreshold,
  hoursToTargetMinutes,
  lockLabel,
  lockModeFor,
  lockScope,
  needsPeerConfirmation,
  selectionSummary,
  selectionTotal,
  weekProgress,
} from '../goals';

describe('goalThreshold (mirrors public.goal_threshold)', () => {
  it.each([
    [0, 1],
    [1, 1],
    [2, 1],
    [3, 2],
    [4, 2],
    [5, 3],
    [9, 3],
  ])('%i others need %i', (others, need) => {
    expect(goalThreshold(others)).toBe(need);
  });
});

describe('needsPeerConfirmation', () => {
  it('only in a room, with others there, when the room confirms', () => {
    expect(needsPeerConfirmation({ inRoom: true, othersInSession: 2, confirmation: 'peer' })).toBe(true);
    expect(needsPeerConfirmation({ inRoom: true, othersInSession: 0, confirmation: 'peer' })).toBe(false);
    expect(needsPeerConfirmation({ inRoom: true, othersInSession: 2, confirmation: 'self' })).toBe(false);
    expect(needsPeerConfirmation({ inRoom: false, othersInSession: 0, confirmation: 'peer' })).toBe(false);
  });
});

describe('goalCounts', () => {
  it('counts confirmed, self and unverified; not pending or disputed', () => {
    expect(['confirmed', 'self', 'unverified', 'pending', 'disputed', null].map((s) => goalCounts(s as never))).toEqual([
      true, true, true, false, false, false,
    ]);
  });
});

describe('lock mode', () => {
  it('strict rooms force allow-list mode', () => {
    expect(lockModeFor('strict', 'block')).toBe('allow');
    expect(lockModeFor('any', 'block')).toBe('block');
    expect(lockModeFor(null, 'allow')).toBe('allow');
  });
  it('maps to the server scope', () => {
    expect(lockScope('block')).toBe('blocklist');
    expect(lockScope('allow')).toBe('allowlist');
  });
  it('labels what the room sees', () => {
    expect(lockLabel({ mode: 'screen_time', scope: 'blocklist', blocked: 4 })).toBe('4 apps locked');
    expect(lockLabel({ mode: 'screen_time', scope: 'blocklist', blocked: 1 })).toBe('1 app locked');
    expect(lockLabel({ mode: 'screen_time', scope: 'allowlist' })).toBe('Everything locked');
    expect(lockLabel({ mode: 'honor' })).toBe('Phone down');
    expect(lockLabel({ mode: null })).toBe('');
  });
});

describe('selections', () => {
  it('totals and summarizes', () => {
    expect(selectionTotal({ apps: 3, categories: 1, webDomains: 2 })).toBe(6);
    expect(selectionSummary({ apps: 3, categories: 1, webDomains: 2 })).toBe('3 apps, 1 category, 2 sites');
    expect(selectionSummary({ apps: 1, categories: 0, webDomains: 0 })).toBe('1 app');
    expect(selectionSummary({ apps: 0, categories: 0, webDomains: 0 })).toBe('Nothing picked yet');
  });
});

describe('weekProgress', () => {
  it('reports progress toward a target', () => {
    expect(weekProgress(90, 600)).toEqual({ fraction: 0.15, label: '1h 30m of 10h', done: false });
    expect(weekProgress(700, 600)).toEqual({ fraction: 1, label: '11h 40m of 10h', done: true });
  });
  it('without a target shows time only', () => {
    expect(weekProgress(45, null)).toEqual({ fraction: 0, label: '45m this week', done: false });
  });
});

describe('hoursToTargetMinutes', () => {
  it('clamps to 1–168 whole hours', () => {
    expect(hoursToTargetMinutes(10)).toBe(600);
    expect(hoursToTargetMinutes(0.4)).toBe(60);
    expect(hoursToTargetMinutes(500)).toBe(10080);
    expect(hoursToTargetMinutes(0)).toBeNull();
    expect(hoursToTargetMinutes(NaN)).toBeNull();
  });
});
