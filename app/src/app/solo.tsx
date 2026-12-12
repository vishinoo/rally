import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert } from 'react-native';

import * as Focus from '../../modules/rally-focus';
import { lockLabel, type GoalStatus } from '@/core/goals';
import { clockOffsetMs, focusProgress, formatClock, phaseOf, remainingMs, serverNow } from '@/core/timer';
import { emergencyUnlock, putPhoneAway, releaseLockFor } from '@/features/lock';
import { RoomView } from '@/features/room-view';
import { useAuth, useUserId } from '@/lib/auth';
import { rpc, supabase } from '@/lib/supabase';
import { nameOf, type FocusParticipant, type FocusSession } from '@/lib/types';
import { useNow } from '@/lib/use-now';

/** Solo focus: same authoritative session engine, no room. */
export default function Solo() {
  const uid = useUserId();
  const { profile } = useAuth();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const state = useQuery({
    queryKey: ['solo', uid],
    enabled: !!uid,
    queryFn: async () => {
      const started = Date.now();
      const serverIso = await rpc<string>('server_now');
      const offsetMs = clockOffsetMs(serverIso, started, Date.now());
      const { data: sessions } = await supabase
        .from('focus_sessions')
        .select('*')
        .is('room_id', null)
        .eq('created_by', uid)
        .order('created_at', { ascending: false })
        .limit(1);
      const session = (sessions?.[0] as FocusSession | undefined) ?? null;
      let me: FocusParticipant | null = null;
      if (session) {
        const { data } = await supabase.from('focus_participants').select('*').eq('session_id', session.id).eq('user_id', uid).maybeSingle();
        me = (data as FocusParticipant | null) ?? null;
      }
      return { session, me, offsetMs };
    },
  });
  const now = serverNow(useNow(1000), state.data?.offsetMs ?? 0);
  const session = state.data?.session ?? null;
  const me = state.data?.me ?? null;
  const rawPhase = session ? phaseOf(session, now) : 'idle';
  // a solo session older than its break is simply over
  const phase = rawPhase === 'done' ? 'idle' : rawPhase;

  useEffect(() => {
    if (phase !== 'focus') releaseLockFor(session?.id);
  }, [phase, session?.id]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: ['solo', uid] });
    } catch (e) {
      Alert.alert('Something went wrong', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const phoneAway = !!me?.phone_away_at && !me.lock_broken_at;
  return (
    <RoomView
      name="Solo focus"
      subtitle="Just you · friends can see you're studying"
      phase={phase}
      clock={session ? formatClock(remainingMs(session, now)) : '00:00'}
      progress={session ? focusProgress(session, now) : 0}
      sessionLabel={session ? `Solo · ${Math.round(session.duration_seconds / 60)} min` : ''}
      groupObjective=""
      durationSeconds={session?.duration_seconds ?? 0}
      inSession={!!me && phase !== 'idle'}
      myObjective={me?.objective ?? ''}
      phoneAway={phoneAway}
      phoneMode={(me?.phone_away_mode as 'screen_time' | 'honor' | null) ?? null}
      lockAvailable={Focus.isLockSupported()}
      myLockText={me ? lockLabel({ mode: me.phone_away_mode, scope: me.lock_scope, blocked: me.lock_blocked_count }) : undefined}
      myGoalStatus={(me?.goal_status as GoalStatus | null | undefined) ?? null}
      peerCheck={false}
      reported={!!me?.reported_at}
      people={[
        {
          id: uid,
          name: profile ? nameOf(profile) : 'You',
          avatarPath: profile?.avatar_path,
          status: phase === 'focus' ? 'studying' : phase === 'break' ? (me?.reported_at ? 'finished' : 'break') : 'break',
          goal: me?.objective ?? '',
          phoneAway,
          completedGoal: me?.completed_goal ?? null,
          goalStatus: (me?.goal_status as GoalStatus | null | undefined) ?? null,
          lockText: me ? lockLabel({ mode: me.phone_away_mode, scope: me.lock_scope, blocked: me.lock_blocked_count }) : '',
          isMe: true,
        },
      ]}
      lines={[]}
      busy={busy}
      canStart={phase === 'idle'}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      onInvite={() => router.push('/room/new')}
      onStart={(seconds, objective) =>
        run(async () => {
          const s = await rpc<FocusSession>('start_session', { p_room: null, p_duration_seconds: seconds, p_objective: '' });
          if (objective) await rpc('set_session_objective', { p_session: s.id, p_objective: objective });
        })
      }
      onJoin={() => {}}
      onLeave={() =>
        session &&
        run(async () => {
          await rpc('cancel_session', { p_session: session.id });
          await releaseLockFor(session.id);
        })
      }
      onObjective={(t) => session && phase !== 'idle' && run(() => rpc('set_session_objective', { p_session: session.id, p_objective: t }))}
      onTogglePhone={() =>
        session &&
        run(async () => {
          if (phoneAway) return rpc('set_phone_away', { p_session: session.id, p_on: false, p_mode: 'honor' });
          return putPhoneAway({ sessionId: session.id, endsAtIso: new Date(Date.parse(session.ends_at) - (state.data?.offsetMs ?? 0)).toISOString(), roomName: 'Solo focus' });
        })
      }
      onEmergencyUnlock={() =>
        session &&
        run(() => emergencyUnlock(session.id))
      }
      onReport={(goal) => session && run(() => rpc('report_result', { p_session: session.id, p_completed_goal: goal }))}
      onStartNext={() => session && run(() => rpc('start_session', { p_room: null, p_duration_seconds: session.duration_seconds, p_objective: '' }))}
      onSend={() => {}}
      hideChat
    />
  );
}
