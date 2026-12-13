import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';

import type { StakeSummary } from '@/core/stakes';
import { clockOffsetMs } from '@/core/timer';
import { useUserId } from './auth';
import { rpc, supabase } from './supabase';
import type {
  ActivityEvent,
  Category,
  Challenge,
  ChallengeParticipant,
  ChallengeSubmission,
  ChallengeVote,
  FocusParticipant,
  FocusSession,
  Friendship,
  LeaderboardRow,
  MiniProfile,
  Notification,
  PointTransaction,
  Profile,
  Room,
  RoomMember,
  RoomMessage,
} from './types';

const MINI = 'id, username, display_name, avatar_path';

async function unwrap<T>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data as T;
}

export const qk = {
  myRooms: ['rooms', 'mine'] as const,
  publicRooms: (q: string) => ['rooms', 'public', q] as const,
  room: (id: string) => ['room', id] as const,
  roomMembers: (id: string) => ['room', id, 'members'] as const,
  roomState: (id: string) => ['room', id, 'state'] as const,
  participants: (sessionId: string) => ['session', sessionId, 'participants'] as const,
  messages: (roomId: string) => ['room', roomId, 'messages'] as const,
  activity: (roomId: string) => ['room', roomId, 'activity'] as const,
  friends: ['friends'] as const,
  friendsStudying: ['friends', 'studying'] as const,
  notifications: ['notifications'] as const,
  challenges: ['challenges'] as const,
  challenge: (id: string) => ['challenge', id] as const,
  leaderboard: (scope: string, period: string, room?: string | null) => ['leaderboard', scope, period, room ?? ''] as const,
  profile: (username: string) => ['profile', username] as const,
  ledger: (userId: string) => ['ledger', userId] as const,
  achievements: (userId: string) => ['achievements', userId] as const,
  categories: ['categories'] as const,
  todayStats: (userId: string) => ['stats', userId] as const,
  weekly: (roomId?: string | null) => ['weekly', roomId ?? 'me'] as const,
  friendsOverview: ['friends', 'overview'] as const,
  goalVotes: (sessionId: string) => ['session', sessionId, 'goal-votes'] as const,
  /** under qk.challenge(id), so invalidating the challenge refreshes it */
  challengeBoard: (id: string) => ['challenge', id, 'board'] as const,
  pointsSummary: ['points', 'summary'] as const,
};

// ---------------------------------------------------------------- rooms
export type RoomWithMeta = Room & {
  role: RoomMember['role'];
  is_favourite: boolean;
  live: FocusSession | null;
  members: MiniProfile[];
};

export function useMyRooms() {
  const uid = useUserId();
  return useQuery({
    queryKey: qk.myRooms,
    enabled: !!uid,
    queryFn: async (): Promise<RoomWithMeta[]> => {
      const memberships = await unwrap(
        supabase
          .from('room_members')
          .select(`role, is_favourite, rooms!inner(*)`)
          .eq('user_id', uid)
          .is('banned_at', null)
          .is('rooms.archived_at', null),
      );
      const rooms = (memberships as unknown as { role: RoomMember['role']; is_favourite: boolean; rooms: Room }[]) ?? [];
      const ids = rooms.map((r) => r.rooms.id);
      if (ids.length === 0) return [];
      const [live, members] = await Promise.all([
        unwrap(supabase.from('focus_sessions').select('*').in('room_id', ids).in('status', ['active', 'break'])),
        unwrap(supabase.from('room_members').select(`room_id, profiles!room_members_user_id_fkey(${MINI})`).in('room_id', ids).is('banned_at', null)),
      ]);
      return rooms
        .map((r) => ({
          ...r.rooms,
          role: r.role,
          is_favourite: r.is_favourite,
          live: (live as FocusSession[]).find((s) => s.room_id === r.rooms.id) ?? null,
          members: (members as unknown as { room_id: string; profiles: MiniProfile }[])
            .filter((m) => m.room_id === r.rooms.id)
            .map((m) => m.profiles),
        }))
        .sort((a, b) => Number(b.is_favourite) - Number(a.is_favourite) || Number(!!b.live) - Number(!!a.live) || b.created_at.localeCompare(a.created_at));
    },
  });
}

export function usePublicRooms(search: string) {
  return useQuery({
    queryKey: qk.publicRooms(search),
    queryFn: async () => {
      let q = supabase.from('rooms').select('*, room_members(count)').eq('visibility', 'public').is('archived_at', null).order('created_at', { ascending: false }).limit(40);
      if (search.trim()) q = q.ilike('name', `%${search.trim()}%`);
      return (await unwrap(q)) as unknown as (Room & { room_members: { count: number }[] })[];
    },
  });
}

export function useRoom(id: string) {
  return useQuery({
    queryKey: qk.room(id),
    enabled: !!id,
    queryFn: async () => (await unwrap(supabase.from('rooms').select('*').eq('id', id).maybeSingle())) as Room | null,
  });
}

export type MemberWithProfile = RoomMember & { profile: MiniProfile };
export function useRoomMembers(id: string) {
  return useQuery({
    queryKey: qk.roomMembers(id),
    enabled: !!id,
    queryFn: async () => {
      const rows = await unwrap(
        supabase.from('room_members').select(`*, profile:profiles!room_members_user_id_fkey(${MINI})`).eq('room_id', id).order('joined_at'),
      );
      return rows as unknown as MemberWithProfile[];
    },
  });
}

/** Live session + server clock offset (server is the source of truth). */
export function useRoomState(id: string) {
  return useQuery({
    queryKey: qk.roomState(id),
    enabled: !!id,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const started = Date.now();
      const data = await rpc<{ server_now: string; session: FocusSession | null }>('get_room_state', { p_room: id });
      const offsetMs = clockOffsetMs(data.server_now, started, Date.now());
      return { session: data.session, offsetMs };
    },
  });
}

export type ParticipantWithProfile = FocusParticipant & { profile: MiniProfile };
export function useParticipants(sessionId: string | null | undefined) {
  return useQuery({
    queryKey: qk.participants(sessionId ?? ''),
    enabled: !!sessionId,
    queryFn: async () =>
      (await unwrap(
        supabase.from('focus_participants').select(`*, profile:profiles!focus_participants_user_id_fkey(${MINI})`).eq('session_id', sessionId!).order('joined_at'),
      )) as unknown as ParticipantWithProfile[],
  });
}

export type MessageWithProfile = RoomMessage & { profile: MiniProfile };
export function useRoomMessages(roomId: string) {
  return useQuery({
    queryKey: qk.messages(roomId),
    enabled: !!roomId,
    queryFn: async () =>
      (await unwrap(
        supabase.from('room_messages').select(`*, profile:profiles!room_messages_user_id_fkey(${MINI})`).eq('room_id', roomId).order('created_at', { ascending: false }).limit(30),
      )) as unknown as MessageWithProfile[],
  });
}

export type ActivityWithProfile = ActivityEvent & { actor: MiniProfile };
export function useRoomActivity(roomId: string) {
  return useQuery({
    queryKey: qk.activity(roomId),
    enabled: !!roomId,
    queryFn: async () =>
      (await unwrap(
        supabase.from('activity_events').select(`*, actor:profiles!activity_events_actor_id_fkey(${MINI})`).eq('room_id', roomId).order('created_at', { ascending: false }).limit(30),
      )) as unknown as ActivityWithProfile[],
  });
}

/** Recent activity across the user's rooms and friends (dashboard). */
export function useRecentActivity() {
  const uid = useUserId();
  return useQuery({
    queryKey: ['activity', 'recent'],
    enabled: !!uid,
    queryFn: async () =>
      (await unwrap(
        supabase.from('activity_events').select(`*, actor:profiles!activity_events_actor_id_fkey(${MINI})`).order('created_at', { ascending: false }).limit(8),
      )) as unknown as ActivityWithProfile[],
  });
}

/**
 * Realtime for one room: postgres_changes (RLS-filtered) invalidate queries;
 * presence on the private channel room:<id> carries live status.
 * Subscriptions are removed on unmount; the channel resubscribes itself on reconnect.
 */
export interface PresenceState {
  user_id: string;
  status: 'studying' | 'break' | 'away' | 'finished';
  phone_away: boolean;
}
export function useRoomRealtime(
  roomId: string,
  sessionId: string | null | undefined,
  me: PresenceState | null,
  onPresence: (list: PresenceState[]) => void,
) {
  const qc = useQueryClient();
  const meRef = useRef(me);
  const presenceCb = useRef(onPresence);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const joined = useRef(false);
  useEffect(() => {
    meRef.current = me;
    presenceCb.current = onPresence;
  });
  const userId = me?.user_id;
  useEffect(() => {
    if (!roomId) return;
    const channel = supabase.channel(`room:${roomId}`, { config: { private: true, presence: { key: userId ?? 'anon' } } });
    channelRef.current = channel;
    joined.current = false;
    channel
      .on('postgres_changes', { event: '*', schema: 'public', table: 'focus_sessions', filter: `room_id=eq.${roomId}` }, () => {
        qc.invalidateQueries({ queryKey: qk.roomState(roomId) });
        qc.invalidateQueries({ queryKey: qk.myRooms });
        qc.invalidateQueries({ queryKey: qk.weekly(roomId) });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_messages', filter: `room_id=eq.${roomId}` }, () =>
        qc.invalidateQueries({ queryKey: qk.messages(roomId) }),
      )
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'activity_events', filter: `room_id=eq.${roomId}` }, () =>
        qc.invalidateQueries({ queryKey: qk.activity(roomId) }),
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_members', filter: `room_id=eq.${roomId}` }, () =>
        qc.invalidateQueries({ queryKey: qk.roomMembers(roomId) }),
      );
    if (sessionId) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table: 'focus_participants', filter: `session_id=eq.${sessionId}` }, () =>
        qc.invalidateQueries({ queryKey: qk.participants(sessionId) }).then(() => qc.invalidateQueries({ queryKey: ['claims'] })),
      );
      channel.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'goal_confirmations', filter: `session_id=eq.${sessionId}` }, () =>
        qc.invalidateQueries({ queryKey: qk.goalVotes(sessionId) }),
      );
    }
    channel.on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState<PresenceState>();
      presenceCb.current(Object.values(state).flatMap((arr) => arr.map((p) => ({ user_id: p.user_id, status: p.status, phone_away: p.phone_away }))));
    });
    channel.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        // catch up on anything missed while disconnected
        qc.invalidateQueries({ queryKey: ['room', roomId] });
        if (sessionId) qc.invalidateQueries({ queryKey: qk.participants(sessionId) });
        joined.current = true;
        if (meRef.current) await channel.track(meRef.current);
      }
    });
    return () => {
      joined.current = false;
      channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [roomId, sessionId, qc, userId]);

  // Status changes update presence on the open channel instead of reconnecting.
  const status = me?.status;
  const phoneAway = me?.phone_away;
  useEffect(() => {
    const ch = channelRef.current;
    if (!ch || !joined.current || !meRef.current) return;
    ch.track(meRef.current).catch(() => {});
  }, [status, phoneAway]);
}

// ---------------------------------------------------------------- friends
export type FriendshipWithPeople = Friendship & { requester: MiniProfile; addressee: MiniProfile };
export function useFriendships() {
  const uid = useUserId();
  return useQuery({
    queryKey: qk.friends,
    enabled: !!uid,
    queryFn: async () => {
      const rows = (await unwrap(
        supabase
          .from('friendships')
          .select(`*, requester:profiles!friendships_requester_id_fkey(${MINI}), addressee:profiles!friendships_addressee_id_fkey(${MINI})`)
          .order('created_at', { ascending: false }),
      )) as unknown as FriendshipWithPeople[];
      const other = (f: FriendshipWithPeople) => (f.requester_id === uid ? f.addressee : f.requester);
      return {
        friends: rows.filter((f) => f.status === 'accepted').map((f) => ({ ...other(f), friendship_id: f.id })),
        incoming: rows.filter((f) => f.status === 'pending' && f.addressee_id === uid),
        outgoing: rows.filter((f) => f.status === 'pending' && f.requester_id === uid),
      };
    },
  });
}

/** Friends who are in a live session right now (only rooms you can see, via RLS). */
export function useFriendsStudying() {
  const uid = useUserId();
  const friends = useFriendships();
  const ids = friends.data?.friends.map((f) => f.id) ?? [];
  return useQuery({
    queryKey: [...qk.friendsStudying, ids.join(',')],
    enabled: !!uid && ids.length > 0,
    refetchInterval: 60_000,
    queryFn: async () => {
      const rows = (await unwrap(
        supabase
          .from('focus_participants')
          .select(`user_id, phone_away_at, left_at, session:focus_sessions!inner(id, room_id, status, ends_at, break_ends_at, rooms(name)), profile:profiles!focus_participants_user_id_fkey(${MINI})`)
          .in('user_id', ids)
          .is('left_at', null)
          .in('session.status', ['active', 'break']),
      )) as unknown as {
        user_id: string;
        phone_away_at: string | null;
        session: { id: string; room_id: string | null; status: string; ends_at: string; break_ends_at: string; rooms: { name: string } | null };
        profile: MiniProfile;
      }[];
      return rows;
    },
  });
}

export function useUserSearch(term: string) {
  const uid = useUserId();
  return useQuery({
    queryKey: ['search', term],
    enabled: term.trim().length >= 2,
    queryFn: async () =>
      (await unwrap(
        supabase.from('profiles').select(`${MINI}, institution`).or(`username.ilike.%${term.trim()}%,display_name.ilike.%${term.trim()}%`).neq('id', uid).limit(20),
      )) as unknown as (MiniProfile & { institution: string | null })[],
  });
}

// ---------------------------------------------------------------- notifications
export function useNotifications() {
  const uid = useUserId();
  const qc = useQueryClient();
  useEffect(() => {
    if (!uid) return;
    const ch = supabase
      .channel(`notifications:${uid}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${uid}` }, () => {
        qc.invalidateQueries({ queryKey: qk.notifications });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [uid, qc]);
  return useQuery({
    queryKey: qk.notifications,
    enabled: !!uid,
    queryFn: async () =>
      (await unwrap(
        supabase.from('notifications').select(`*, actor:profiles!notifications_actor_id_fkey(${MINI})`).eq('user_id', uid).order('created_at', { ascending: false }).limit(60),
      )) as unknown as (Notification & { actor: MiniProfile | null })[],
  });
}

// ---------------------------------------------------------------- challenges
export type ChallengeWithMeta = Challenge & {
  category: Pick<Category, 'slug' | 'name'>;
  participants: (ChallengeParticipant & { profile: MiniProfile })[];
};

export function useChallenges() {
  const uid = useUserId();
  return useQuery({
    queryKey: qk.challenges,
    enabled: !!uid,
    queryFn: async () =>
      (await unwrap(
        supabase
          .from('challenges')
          .select(`*, category:challenge_categories(slug, name), participants:challenge_participants(*, profile:profiles!challenge_participants_user_id_fkey(${MINI}))`)
          .order('deadline', { ascending: true }),
      )) as unknown as ChallengeWithMeta[],
  });
}

export type SubmissionWithVotes = ChallengeSubmission & { profile: MiniProfile; votes: ChallengeVote[] };
export function useChallenge(id: string) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!id) return;
    const ch = supabase
      .channel(`challenge:${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'challenge_submissions', filter: `challenge_id=eq.${id}` }, () =>
        qc.invalidateQueries({ queryKey: qk.challenge(id) }),
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'challenge_votes' }, () => qc.invalidateQueries({ queryKey: qk.challenge(id) }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'challenge_participants', filter: `challenge_id=eq.${id}` }, () => {
        qc.invalidateQueries({ queryKey: qk.challenge(id) });
        qc.invalidateQueries({ queryKey: qk.pointsSummary });
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'challenge_logs', filter: `challenge_id=eq.${id}` }, () =>
        qc.invalidateQueries({ queryKey: qk.challengeBoard(id) }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [id, qc]);
  return useQuery({
    queryKey: qk.challenge(id),
    enabled: !!id,
    queryFn: async () => {
      const [challenge, submissions] = await Promise.all([
        unwrap(
          supabase
            .from('challenges')
            .select(`*, category:challenge_categories(slug, name), creator:profiles!challenges_creator_id_fkey(${MINI}), participants:challenge_participants(*, profile:profiles!challenge_participants_user_id_fkey(${MINI}))`)
            .eq('id', id)
            .maybeSingle(),
        ),
        unwrap(
          supabase
            .from('challenge_submissions')
            .select(`*, profile:profiles!challenge_submissions_user_id_fkey(${MINI}), votes:challenge_votes(*)`)
            .eq('challenge_id', id)
            .order('created_at', { ascending: false }),
        ),
      ]);
      return {
        challenge: challenge as unknown as (ChallengeWithMeta & { creator: MiniProfile }) | null,
        submissions: submissions as unknown as SubmissionWithVotes[],
      };
    },
  });
}

export function useChallengeProgress(challengeId: string, userId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['challenge', challengeId, 'progress', userId],
    enabled: enabled && !!challengeId && !!userId,
    queryFn: () => rpc<number | null>('challenge_progress', { p_challenge: challengeId, p_user: userId }),
  });
}

export interface BoardRow {
  user_id: string;
  status: ChallengeParticipant['status'];
  progress: number | null;
  required: number | null;
  points_delta: number | null;
}

/**
 * Everyone's progress on a challenge. Settles first (refresh_challenge), so a
 * reached target or a passed deadline shows the result as soon as you look.
 */
export function useChallengeBoard(challengeId: string, enabled = true) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: qk.challengeBoard(challengeId),
    enabled: enabled && !!challengeId,
    queryFn: async () => {
      // Writes only when something changed, so the realtime refetch it may cause doesn't loop.
      await rpc<null>('refresh_challenge', { p_challenge: challengeId }).catch(() => null);
      const rows = await rpc<BoardRow[]>('challenge_board', { p_challenge: challengeId });
      qc.invalidateQueries({ queryKey: qk.pointsSummary });
      return rows;
    },
  });
}

/** Your points: total, free to stake, at stake, and your won/lost record. */
export function usePointsSummary(enabled = true) {
  return useQuery({
    queryKey: qk.pointsSummary,
    enabled,
    queryFn: () => rpc<StakeSummary>('points_summary'),
  });
}

export function useCategories() {
  return useQuery({
    queryKey: qk.categories,
    staleTime: Infinity,
    queryFn: async () => (await unwrap(supabase.from('challenge_categories').select('*').eq('is_active', true).order('name'))) as Category[],
  });
}

// ---------------------------------------------------------------- points & profiles
export function useLeaderboard(scope: 'room' | 'friends', period: 'week' | 'month' | 'all', roomId?: string | null) {
  return useQuery({
    queryKey: qk.leaderboard(scope, period, roomId),
    enabled: scope === 'friends' || !!roomId,
    queryFn: () => rpc<LeaderboardRow[]>('leaderboard', { p_scope: scope, p_period: period, p_room: roomId ?? null }),
  });
}

export function useProfileByUsername(username: string) {
  return useQuery({
    queryKey: qk.profile(username),
    enabled: !!username,
    queryFn: async () => (await unwrap(supabase.from('profiles').select('*').eq('username', username).maybeSingle())) as Profile | null,
  });
}

export function useLedger(userId: string) {
  return useQuery({
    queryKey: qk.ledger(userId),
    enabled: !!userId,
    queryFn: async () =>
      (await unwrap(supabase.from('point_transactions').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(30))) as PointTransaction[],
  });
}

export function useAchievements(userId: string) {
  return useQuery({
    queryKey: qk.achievements(userId),
    enabled: !!userId,
    queryFn: async () => {
      const [all, mine] = await Promise.all([
        unwrap(supabase.from('achievements').select('*').order('slug')),
        unwrap(supabase.from('user_achievements').select('*').eq('user_id', userId)),
      ]);
      const earned = new Set((mine as { achievement_id: string }[]).map((m) => m.achievement_id));
      return (all as { id: string; slug: string; name: string; description: string; icon: string }[]).map((a) => ({ ...a, earned: earned.has(a.id) }));
    },
  });
}


// ---------------------------------------------------------------- goals
export interface WeeklyProgress {
  week_start: string;
  target_minutes: number | null;
  minutes: number;
  /** personal only */
  sessions?: number;
  locked_sessions?: number;
  goals_done?: number;
  goals_confirmed?: number;
  /** room only: each member's minutes, most first */
  members?: { user_id: string; minutes: number }[];
}

/** This week's server-measured progress: yours, or a room's (pass roomId). */
export function useWeeklyProgress(roomId?: string | null) {
  const uid = useUserId();
  return useQuery({
    queryKey: qk.weekly(roomId),
    enabled: !!uid && roomId !== '',
    queryFn: () => rpc<WeeklyProgress>('weekly_progress', roomId ? { p_room: roomId } : {}),
  });
}

export interface GoalVote {
  session_id: string;
  user_id: string;
  voter_id: string;
  approve: boolean;
}

/** Confirmations cast in a session (visible to its participants). */
export function useGoalVotes(sessionId: string | null | undefined) {
  return useQuery({
    queryKey: qk.goalVotes(sessionId ?? ''),
    enabled: !!sessionId,
    queryFn: async () =>
      (await unwrap(supabase.from('goal_confirmations').select('session_id, user_id, voter_id, approve').eq('session_id', sessionId!))) as GoalVote[],
  });
}

// ---------------------------------------------------------------- friends overview
export interface FriendOverview {
  user_id: string;
  username: string;
  display_name: string;
  avatar_path: string | null;
  current_streak: number;
  week_minutes: number;
  studying: boolean;
  session_ends_at: string | null;
  /** Only when you can see the room (public, or you're a member). */
  room_id: string | null;
  room_name: string | null;
}

/** Friends with live status and this week's minutes, studying first. */
export function useFriendsOverview() {
  const uid = useUserId();
  return useQuery({
    queryKey: qk.friendsOverview,
    enabled: !!uid,
    refetchInterval: 60_000,
    queryFn: () => rpc<FriendOverview[]>('friends_overview'),
  });
}

export interface PendingClaim {
  session_id: string;
  user_id: string;
  username: string;
  display_name: string;
  avatar_path: string | null;
  objective: string;
  room_id: string | null;
  room_name: string | null;
  closes_at: string;
  approvals: number;
  needed: number;
}

/** Goal claims waiting on your confirmation (all rooms, or one room). */
export function usePendingClaims(roomId?: string | null) {
  const uid = useUserId();
  return useQuery({
    queryKey: ['claims', roomId ?? 'all'] as const,
    enabled: !!uid,
    refetchInterval: 60_000,
    queryFn: () => rpc<PendingClaim[]>('pending_goal_claims', roomId ? { p_room: roomId } : {}),
  });
}
