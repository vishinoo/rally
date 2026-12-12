import { describe, expect, it } from 'vitest';
import {
  clockLabel, clockSteps, defaultCaption, defaultHook, endCardLines, formatDuration, gridFor,
  recapPlan, recapTiming, RECAP_HEIGHT, RECAP_WIDTH,
} from '../layout';

const area = (r: { width: number; height: number }) => r.width * r.height;

describe('gridFor', () => {
  it.each([
    [1, 1, 1, 0], [2, 1, 2, 0], [3, 2, 2, 1], [4, 2, 2, 0], [5, 2, 3, 1], [6, 2, 3, 0],
  ])('%i people -> %ix%i with %i empty', (people, cols, rows, empty) => {
    const g = gridFor(people);
    expect([g.cols, g.rows]).toEqual([cols, rows]);
    expect(g.tiles).toHaveLength(people);
    expect(g.empty).toHaveLength(empty);
  });

  it('cells cover the frame exactly with no gaps or overlap', () => {
    for (let n = 1; n <= 6; n++) {
      const g = gridFor(n);
      const cells = [...g.tiles, ...g.empty];
      expect(cells.reduce((a, r) => a + area(r), 0)).toBe(RECAP_WIDTH * RECAP_HEIGHT);
      for (const r of cells) {
        expect(r.x + r.width).toBeLessThanOrEqual(RECAP_WIDTH);
        expect(r.y + r.height).toBeLessThanOrEqual(RECAP_HEIGHT);
        expect(Number.isInteger(r.x) && Number.isInteger(r.width)).toBe(true);
      }
    }
  });

  it('2x3 tiles are 540x640', () => {
    expect(gridFor(6).tiles[5]).toEqual({ x: 540, y: 1280, width: 540, height: 640 });
  });

  it('rejects 0 and 7 people', () => {
    expect(() => gridFor(0)).toThrow(RangeError);
    expect(() => gridFor(7)).toThrow(RangeError);
  });
});

describe('recapTiming', () => {
  it('3h at one frame per 5s fills the 15s maximum', () => {
    const t = recapTiming((3 * 3600) / 5); // 2160 frames = 72s natural
    expect(t.mainSeconds).toBe(11);
    expect(t.totalSeconds).toBe(15);
    expect(t.timeScale).toBeCloseTo(11 / 72);
  });

  it('25 min session plays at natural speed', () => {
    const t = recapTiming(300); // 10s natural
    expect(t.mainSeconds).toBe(10);
    expect(t.timeScale).toBe(1);
    expect(t.totalSeconds).toBe(14);
  });

  it('very short clips are stretched to the minimum, never below 8s total', () => {
    const t = recapTiming(30);
    expect(t.mainSeconds).toBe(4);
    expect(t.totalSeconds).toBe(8);
    expect(t.timeScale).toBe(4);
  });

  it('rejects empty clips', () => {
    expect(() => recapTiming(0)).toThrow();
  });
});

describe('labels', () => {
  it('formats durations', () => {
    expect(formatDuration(3 * 3600 + 12 * 60)).toBe('3h 12m');
    expect(formatDuration(7200)).toBe('2h');
    expect(formatDuration(1500)).toBe('25m');
    expect(formatDuration(45)).toBe('45s');
  });

  it('formats the running clock', () => {
    expect(clockLabel(0)).toBe('0:00');
    expect(clockLabel(1500)).toBe('25:00');
    expect(clockLabel(3 * 3600 + 12 * 60)).toBe('3:12:00');
  });

  it('clock steps run from 0 to the total', () => {
    const s = clockSteps(1500, 60);
    expect(s).toHaveLength(61);
    expect(s[0]).toBe('0:00');
    expect(s[60]).toBe('25:00');
  });

  it('builds hooks and captions', () => {
    expect(defaultHook(5, 'Orgo')).toBe('Our 5-person Orgo lock-in');
    expect(defaultHook(1, ' ')).toBe('My lock-in');
    expect(defaultCaption(5, 'Orgo', 3 * 3600, 15)).toBe('Our 5-person Orgo lock-in, 3h in 15 seconds');
  });

  it('builds end card lines with correct plurals', () => {
    expect(endCardLines({ focusSeconds: 11520, people: 5, sessions: 4, phonesTouched: 0, offCamera: 2 })).toEqual([
      '3h 12m · 5 people', '4 sessions · 0 phones touched', '+2 studying off-camera',
    ]);
    expect(endCardLines({ focusSeconds: 1500, people: 1, sessions: 1, phonesTouched: 1 })).toEqual([
      '25m · 1 person', '1 session · 1 phone touched',
    ]);
  });
});

describe('recapPlan', () => {
  it('bundles grid, timing and clock labels', () => {
    const p = recapPlan(4, 300, 1500);
    expect(p.grid.cols).toBe(2);
    expect(p.timing.totalSeconds).toBe(14);
    expect(p.clockLabels.at(-1)).toBe('25:00');
  });
});
