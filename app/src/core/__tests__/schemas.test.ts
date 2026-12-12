import { describe, expect, it } from 'vitest';
import { createChallengeSchema, usernameSchema } from '../schemas';

const base = {
  title: 'Finish 100 pages', description: '', category: 'reading', format: 'individual', metric: 'manual',
  deadlineDays: 7, reward_points: 100, verification: 'self', vote_threshold: 2, invitees: [], room_id: null,
};

describe('schemas', () => {
  it('validates usernames', () => {
    expect(usernameSchema.safeParse('sam_r').success).toBe(true);
    expect(usernameSchema.safeParse('no spaces').success).toBe(false);
    expect(usernameSchema.safeParse('ab').success).toBe(false);
  });
  it('requires a target for measured challenges', () => {
    expect(createChallengeSchema.safeParse({ ...base, metric: 'focus_minutes' }).success).toBe(false);
    expect(createChallengeSchema.safeParse({ ...base, metric: 'focus_minutes', target: 900 }).success).toBe(true);
  });
  it('requires an opponent for head-to-head', () => {
    expect(createChallengeSchema.safeParse({ ...base, format: 'head_to_head' }).success).toBe(false);
  });
  it('caps rewards at 1000 points', () => {
    expect(createChallengeSchema.safeParse({ ...base, reward_points: 5000 }).success).toBe(false);
  });
});
