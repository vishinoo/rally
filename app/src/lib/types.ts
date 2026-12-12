import type { Database } from './database.types';

type PublicTables = Database['public']['Tables'];
export type Row<T extends keyof PublicTables> = PublicTables[T]['Row'];

export type Profile = Row<'profiles'>;
export type Room = Row<'rooms'>;
export type RoomMember = Row<'room_members'>;
export type FocusSession = Row<'focus_sessions'>;
export type FocusParticipant = Row<'focus_participants'>;
export type RoomMessage = Row<'room_messages'>;
export type ActivityEvent = Row<'activity_events'>;
export type Challenge = Row<'challenges'>;
export type ChallengeParticipant = Row<'challenge_participants'>;
export type ChallengeSubmission = Row<'challenge_submissions'>;
export type ChallengeVote = Row<'challenge_votes'>;
export type PointTransaction = Row<'point_transactions'>;
export type Notification = Row<'notifications'>;
export type Friendship = Row<'friendships'>;
export type Category = Row<'challenge_categories'>;

export type MiniProfile = Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_path'>;

export interface LeaderboardRow {
  user_id: string;
  username: string;
  display_name: string;
  avatar_path: string | null;
  points: number;
  focus_seconds: number;
  sessions: number;
  challenges: number;
  streak: number;
  rank: number;
}

export function nameOf(p: Pick<Profile, 'display_name' | 'username'> | null | undefined): string {
  if (!p) return 'Someone';
  return p.display_name?.trim() || String(p.username);
}
