import { z } from 'zod';

export const usernameSchema = z
  .string()
  .trim()
  .min(3, 'At least 3 characters')
  .max(24, 'At most 24 characters')
  .regex(/^[a-zA-Z0-9_]+$/, 'Letters, numbers and underscores only');

export const emailAuthSchema = z.object({
  email: z.string().trim().email('Enter a valid email'),
  password: z.string().min(8, 'At least 8 characters'),
});
export type EmailAuthInput = z.infer<typeof emailAuthSchema>;

export const resetSchema = z.object({ email: z.string().trim().email('Enter a valid email') });

export const profileSchema = z.object({
  username: usernameSchema,
  display_name: z.string().trim().min(1, 'Add your name').max(60),
  bio: z.string().trim().max(280, 'Keep it under 280 characters'),
  institution: z.string().trim().max(120),
});
export type ProfileInput = z.infer<typeof profileSchema>;

export const STUDY_INTERESTS = [
  'Sciences', 'Maths', 'Engineering', 'Medicine', 'Law', 'Humanities',
  'Languages', 'Business', 'Computer science', 'Arts', 'Exam prep', 'Thesis writing',
] as const;

export const ROOM_THEMES = ['library', 'forest', 'brass', 'night', 'paper'] as const;
export type RoomTheme = (typeof ROOM_THEMES)[number];

export const createRoomSchema = z.object({
  name: z.string().trim().min(1, 'Give your room a name').max(60),
  description: z.string().trim().max(280),
  visibility: z.enum(['private', 'public']),
  theme: z.enum(ROOM_THEMES),
  rules: z.string().trim().max(1000),
});
export type CreateRoomInput = z.infer<typeof createRoomSchema>;

export const customMinutesSchema = z.coerce.number().int('Whole minutes').min(1).max(240);

export const objectiveSchema = z.string().trim().max(140, 'Keep it under 140 characters');
export const statusUpdateSchema = z.string().trim().min(1).max(280);

export const CHALLENGE_FORMATS = ['individual', 'head_to_head', 'group', 'weekly', 'streak'] as const;
export const CHALLENGE_METRICS = ['focus_minutes', 'daily_minutes', 'sessions', 'streak_days', 'count', 'manual'] as const;
export const VERIFICATION_METHODS = ['self', 'written', 'image', 'vote'] as const;

export const createChallengeSchema = z
  .object({
    title: z.string().trim().min(3, 'At least 3 characters').max(100),
    description: z.string().trim().max(1000),
    category: z.string().min(1),
    format: z.enum(CHALLENGE_FORMATS),
    metric: z.enum(CHALLENGE_METRICS),
    /** hours for focus_minutes and daily_minutes, otherwise the raw count */
    target: z.coerce.number().positive().max(100000).optional(),
    unit: z.string().trim().max(20),
    duration: z.union([z.literal(1), z.literal(3), z.literal(7), z.literal(14), z.literal(30), z.literal('sunday')]),
    reward_points: z.coerce.number().int().min(0).max(1000),
    verification: z.enum(VERIFICATION_METHODS),
    vote_threshold: z.coerce.number().int().min(1).max(50),
    invitees: z.array(z.string().uuid()),
    room_id: z.string().uuid().nullable(),
  })
  .refine((v) => v.metric === 'manual' || (v.target ?? 0) > 0, {
    message: 'Set a target for measured challenges',
    path: ['target'],
  })
  .refine((v) => v.metric !== 'count' || v.unit.length > 0, {
    message: 'What are you counting? (pages, lectures, workouts…)',
    path: ['unit'],
  })
  .refine((v) => v.metric !== 'daily_minutes' || (v.target ?? 0) <= 16, {
    message: 'At most 16 hours a day',
    path: ['target'],
  })
  .refine((v) => v.format !== 'head_to_head' || v.invitees.length > 0, {
    message: 'Pick at least one friend to challenge',
    path: ['invitees'],
  });
export type CreateChallengeInput = z.infer<typeof createChallengeSchema>;

export const FORMAT_LABELS: Record<(typeof CHALLENGE_FORMATS)[number], string> = {
  individual: 'Individual goal',
  head_to_head: 'First to finish wins',
  group: 'Everyone who hits it wins',
  weekly: 'Weekly challenge',
  streak: 'Streak challenge',
};
export const METRIC_LABELS: Record<(typeof CHALLENGE_METRICS)[number], string> = {
  focus_minutes: 'Total hours',
  daily_minutes: 'Hours every day',
  sessions: 'Focus sessions',
  streak_days: 'Days in a row',
  count: 'Count something',
  manual: 'Done / not done',
};
export const VERIFICATION_LABELS: Record<(typeof VERIFICATION_METHODS)[number], string> = {
  self: 'Self-reported',
  written: 'Written proof',
  image: 'Photo proof',
  vote: 'Group vote',
};
