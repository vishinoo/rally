import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert } from 'react-native';

import * as Focus from '../../modules/rally-focus';
import { clockOffsetMs, focusProgress, formatClock, phaseOf, remainingMs, serverNow } from '@/core/timer';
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
    if (phase !== 'focus' && Focus.getLockState().locked) Focus.stopLock('ended').catch(() => {});
  }, [phase]);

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
      lockAvailable={Focus.isAvailable()}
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
      onLeave={() => session && run(() => rpc('cancel_session', { p_session: session.id }))}
      onObjective={(t) => session && phase !== 'idle' && run(() => rpc('set_session_objective', { p_session: session.id, p_objective: t }))}
      onTogglePhone={() =>
        session &&
        run(async () => {
          if (phoneAway) return rpc('set_phone_away', { p_session: session.id, p_on: false, p_mode: 'honor' });
          if (Focus.isAvailable()) {
            let st = Focus.getAuthorizationStatus();
            if (st === 'notDetermined') st = await Focus.requestAuthorization();
            if (st === 'approved') {
              await Focus.startLock({ sessionId: session.id, endsAtIso: new Date(Date.parse(session.ends_at) - (state.data?.offsetMs ?? 0)).toISOString(), roomName: 'Solo focus' });
              return rpc('set_phone_away', { p_session: session.id, p_on: true, p_mode: 'screen_time' });
            }
          }
          return rpc('set_phone_away', { p_session: session.id, p_on: true, p_mode: 'honor' });
        })
      }
      onEmergencyUnlock={() =>
        session &&
        run(async () => {
          await Focus.stopLock('emergency').catch(() => {});
          await rpc('report_lock_broken', { p_session: session.id, p_reason: 'emergency_unlock' });
        })
      }
      onReport={(goal) => session && run(() => rpc('report_result', { p_session: session.id, p_completed_goal: goal }))}
      onStartNext={() => session && run(() => rpc('start_session', { p_room: null, p_duration_seconds: session.duration_seconds, p_objective: '' }))}
      onSend={() => {}}
      hideChat
    />
  );
}
