import { describe, expect, it } from 'vitest';

import { deadlineFor, fraction, fromServerTarget, isMeasured, progressLabel, signedPoints, stakeProblem, targetLabel, toServerTarget, winRate } from '../stakes';

describe('stakes', () => {
  it('converts hours to minutes for time metrics only', () => {
    expect(toServerTarget('focus_minutes', 15)).toBe(900);
    expect(toServerTarget('daily_minutes', 1.5)).toBe(90);
    expect(toServerTarget('sessions', 5)).toBe(5);
    expect(toServerTarget('manual', 5)).toBeNull();
    expect(toServerTarget('count', 0)).toBeNull();
    expect(fromServerTarget('focus_minutes', 900)).toBe(15);
  });

  it('labels progress the way people say it', () => {
    expect(progressLabel('focus_minutes', 720, 900)).toBe('12 / 15 hrs');
    expect(progressLabel('focus_minutes', 749, 60)).toBe('12.4 / 1 hr');
    expect(progressLabel('count', 40, 100, 'pages')).toBe('40 / 100 pages');
    expect(progressLabel('daily_minutes', 2, 7)).toBe('2 / 7 days');
    expect(progressLabel('sessions', 1, 1)).toBe('1 / 1 session');
    expect(targetLabel('daily_minutes', 120)).toBe('2 hours every day');
    expect(targetLabel('count', 5, 'lectures')).toBe('5 lectures');
  });

  it('measured metrics need no proof', () => {
    expect(isMeasured('daily_minutes')).toBe(true);
    expect(isMeasured('count')).toBe(false);
    expect(isMeasured('manual')).toBe(false);
  });

  it('formats points and records', () => {
    expect(signedPoints(100)).toBe('+100');
    expect(signedPoints(-100)).toBe('−100');
    expect(signedPoints(null)).toBe('0');
    expect(winRate(3, 1)).toBe(75);
    expect(winRate(0, 0)).toBeNull();
    expect(fraction(50, 0)).toBe(0);
    expect(fraction(150, 100)).toBe(1);
  });

  it('checks the stake against free points', () => {
    expect(stakeProblem(100, 50)).toMatch(/50 points free/);
    expect(stakeProblem(50, 50)).toBeNull();
    expect(stakeProblem(0, 0)).toBeNull();
  });

  it('ends deadlines at local midnight', () => {
    const wed = new Date(2026, 11, 9, 15, 30); // Wednesday
    expect(deadlineFor(1, wed)).toEqual(new Date(2026, 11, 10, 0, 0));
    expect(deadlineFor(7, wed)).toEqual(new Date(2026, 11, 16, 0, 0));
    expect(deadlineFor('sunday', wed)).toEqual(new Date(2026, 11, 14, 0, 0));
    const sun = new Date(2026, 11, 13, 9, 0);
    expect(deadlineFor('sunday', sun)).toEqual(new Date(2026, 11, 14, 0, 0));
  });
});
