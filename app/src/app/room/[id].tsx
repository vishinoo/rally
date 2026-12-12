import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Share, View } from 'react-native';
import * as Haptics from 'expo-haptics';

import * as Focus from '../../../modules/rally-focus';
import { goalThreshold, lockLabel, needsPeerConfirmation, weekProgress, type GoalConfirmation, type GoalStatus, type LockPolicy } from '@/core/goals';
import { focusProgress, formatClock, phaseOf, remainingMs, serverNow } from '@/core/timer';
import { activityText, timeAgo } from '@/features/activity';
import { emergencyUnlock as unlockNow, putPhoneAway, releaseLockFor } from '@/features/lock';
import { RoomView, type RoomPerson } from '@/features/room-view';
import { useUserId } from '@/lib/auth';
import { inviteUrl } from '@/lib/links';
import {
  qk,
  useGoalVotes,
  useParticipants,
  usePendingClaims,
  useRoom,
  useRoomActivity,
  useRoomMembers,
  useRoomMessages,
  useRoomRealtime,
  useRoomState,
  useWeeklyProgress,
  type PresenceState,
} from '@/lib/queries';
import { rpc, supabase } from '@/lib/supabase';
import { nameOf } from '@/lib/types';
import { useNow } from '@/lib/use-now';
import { Button, ErrorNote, Loading, Screen, T } from '@/ui/kit';
import { colors, type PresenceStatus } from '@/ui/theme';

export default function RoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const uid = useUserId();
  const qc = useQueryClient();
  const room = useRoom(id);
  const members = useRoomMembers(id);
  const state = useRoomState(id);
  const session = state.data?.session ?? null;
  const offset = state.data?.offsetMs ?? 0;
  const participants = useParticipants(session?.id);
  const messages = useRoomMessages(id);
  const activity = useRoomActivity(id);
  const votes = useGoalVotes(session?.id);
  const claims = usePendingClaims(id);
  const week = useWeeklyProgress(id);
  const deviceNow = useNow(1000);
  const now = serverNow(deviceNow, offset);
  const [online, setOnline] = useState<PresenceState[]>([]);
  const [busy, setBusy] = useState(false);
  const [filming, setFilming] = useState(() => Focus.isCapturing());

  const phase = session ? phaseOf(session, now) : 'idle';
  const mine = participants.data?.find((p) => p.user_id === uid) ?? null;
  const inSession = !!mine && !mine.left_at && !!session;
  const lockActive = !!mine?.phone_away_at && mine.phone_away_mode === 'screen_time' && !mine.lock_broken_at;
  const phoneAway = !!mine?.phone_away_at && !mine.lock_broken_at;
  const isMember = !!members.data?.some((m) => m.user_id === uid && !m.banned_at);

  // When the server-derived phase changes, refetch the authoritative row once.
  const lastPhase = useRef(phase);
  useEffect(() => {
    if (lastPhase.current !== phase) {
      lastPhase.current = phase;
      qc.invalidateQueries({ queryKey: qk.roomState(id) });
      if (session) qc.invalidateQueries({ queryKey: qk.participants(session.id) });
      if (phase === 'break') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
  }, [phase, id, qc, session]);

  // Phone lock lifecycle: lift it at the break (the system extension also does this
  // for sessions ≥ 15 min), and detect Screen Time permission being revoked.
  useEffect(() => {
    if (phase !== 'focus') releaseLockFor(session?.id);
  }, [phase, session?.id]);
  useEffect(() => {
    if (!session || !lockActive) return;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && phaseOf(session, serverNow(Date.now(), offset)) === 'focus' && Focus.getAuthorizationStatus() !== 'approved') {
        rpc('report_lock_broken', { p_session: session.id, p_reason: 'authorization_revoked' }).catch(() => {});
      }
    });
    return () => sub.remove();
  }, [session, lockActive, offset]);

  // Timelapse: finish and upload the clip when focus ends.
  const finishing = useRef(false);
  const finishClip = useCallback(
    async (sessionId: string) => {
      if (finishing.current || !Focus.isCapturing()) return;
      finishing.current = true;
      try {
        const clip = await Focus.stopCapture();
        setFilming(false);
        const path = `${sessionId}/${uid}/clip.mp4`;
        const body = await fetch(clip.fileUri).then((r) => r.arrayBuffer());
        const { error } = await supabase.storage.from('timelapses').upload(path, body, { contentType: 'video/mp4', upsert: true });
        if (error) throw error;
        await rpc('register_clip', { p_session: sessionId, p_path: path, p_frames: clip.frames });
      } catch (e) {
        Alert.alert('Timelapse not saved', (e as Error).message);
      } finally {
        finishing.current = false;
        setFilming(Focus.isCapturing());
      }
    },
    [uid],
  );
  useEffect(() => {
    // finishClip only sets state after awaiting the native recorder.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (session && phase !== 'focus' && filming) finishClip(session.id);
  }, [phase, session, filming, finishClip]);

  const myStatus: PresenceStatus = !session || phase === 'idle' || phase === 'done' ? 'break' : phase === 'break' ? (mine?.reported_at ? 'finished' : 'break') : inSession ? 'studying' : 'break';
  const me = useMemo<PresenceState | null>(() => (uid ? { user_id: uid, status: myStatus, phone_away: phoneAway } : null), [uid, myStatus, phoneAway]);
  useRoomRealtime(id, session?.id, isMember ? me : null, setOnline);

  const people: RoomPerson[] = (() => {
    const onlineIds = new Map(online.map((o) => [o.user_id, o]));
    return (members.data ?? [])
      .filter((m) => !m.banned_at)
      .map((m) => {
        const part = participants.data?.find((p) => p.user_id === m.user_id);
        const isOnline = onlineIds.has(m.user_id) || m.user_id === uid;
        let status: PresenceStatus = 'away';
        if (part && !part.left_at && phase === 'focus') status = isOnline ? 'studying' : 'away';
        else if (part && phase === 'break') status = part.reported_at ? 'finished' : 'break';
        else if (part?.left_at) status = 'finished';
        else if (isOnline) status = 'break';
        return {
          id: m.user_id,
          name: nameOf(m.profile),
          avatarPath: m.profile.avatar_path,
          status,
          goal: part?.objective ?? '',
          phoneAway: !!part?.phone_away_at && !part.lock_broken_at,
          completedGoal: part?.completed_goal ?? null,
          goalStatus: (part?.goal_status as GoalStatus | null | undefined) ?? null,
          lockText: part ? lockLabel({ mode: part.phone_away_mode, scope: part.lock_scope, blocked: part.lock_blocked_count }) : '',
          isMe: m.user_id === uid,
        };
      })
      .sort((a, b) => Number(b.isMe) - Number(a.isMe) || ['studying', 'break', 'finished', 'away'].indexOf(a.status) - ['studying', 'break', 'finished', 'away'].indexOf(b.status));
  })();

  const lines = (() => {
    const msgs = (messages.data ?? []).map((m) => ({ id: `m${m.id}`, at: m.created_at, who: m.user_id === uid ? 'You' : nameOf(m.profile), text: `“${m.body}”` }));
    const acts = (activity.data ?? []).map((a) => ({ id: `a${a.id}`, at: a.created_at, who: a.actor_id === uid ? 'You' : nameOf(a.actor), text: activityText(a) }));
    return [...msgs, ...acts].sort((a, b) => b.at.localeCompare(a.at)).map((l) => ({ ...l, ago: timeAgo(l.at, deviceNow) }));
  })();

  const policy = (room.data?.lock_policy as LockPolicy | undefined) ?? 'any';
  const othersInSession = (participants.data?.length ?? 1) - (mine ? 1 : 0);
  const myApprovals = (votes.data ?? []).filter((v) => v.user_id === uid && v.approve).length;
  const roomWeek = week.data ? weekProgress(week.data.minutes, week.data.target_minutes) : null;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.roomState(id) }),
        session ? qc.invalidateQueries({ queryKey: qk.participants(session.id) }) : null,
        session ? qc.invalidateQueries({ queryKey: qk.goalVotes(session.id) }) : null,
        qc.invalidateQueries({ queryKey: ['claims'] }),
      ]);
    } catch (e) {
      Alert.alert('Something went wrong', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const setObjective = (text: string) =>
    inSession && session ? run(() => rpc('set_session_objective', { p_session: session.id, p_objective: text })) : Promise.resolve();

  const togglePhone = async () => {
    if (!session) return;
    if (phoneAway) {
      // only honor mode can be switched off here; a lock ends via emergency unlock
      return run(() => rpc('set_phone_away', { p_session: session.id, p_on: false, p_mode: 'honor' }));
    }
    return run(async () => {
      const mode = await putPhoneAway({
        sessionId: session.id,
        endsAtIso: new Date(Date.parse(session.ends_at) - offset).toISOString(),
        roomName: room.data?.name ?? 'Rally',
        policy,
      });
      if (mode === 'honor' && Focus.isLockSupported()) {
        Alert.alert(
          'Screen Time is off for Rally',
          'Without it Rally can’t lock your apps, so phone-away points aren’t available. Your phone is marked as put down, as a promise to your room. You can turn Screen Time on in Settings › Screen Time.',
        );
      }
    });
  };

  const emergencyUnlock = () =>
    session &&
    run(() => unlockNow(session.id));

  const toggleFilm = async () => {
    if (!session) return;
    if (filming) {
      await finishClip(session.id);
      return;
    }
    const perm = await Focus.requestCameraPermission();
    if (perm !== 'granted') {
      Alert.alert('Camera access needed', 'Allow camera access in Settings to film your timelapse.');
      return;
    }
    await run(async () => {
      await rpc('set_film_opt_in', { p_session: session.id, p_on: true });
      await Focus.startCapture({ sessionId: session.id, intervalSeconds: 5 });
      setFilming(true);
    });
  };

  const invite = async () => {
    if (!room.data) return;
    const res = await Share.share({ message: `Study with me in ${room.data.name} on Rally: ${inviteUrl(room.data.invite_code)}` });
    if (res.action === Share.sharedAction) rpc('record_invite_shared', { p_room: id }).catch(() => {});
  };

  if (room.isLoading || members.isLoading || state.isLoading) return <Loading dark />;
  if (room.error || !room.data) {
    return (
      <Screen dark>
        <ErrorNote dark message="This room doesn't exist or you don't have access." onRetry={() => router.back()} />
      </Screen>
    );
  }
  if (!isMember) {
    return (
      <Screen dark>
        <View style={{ marginTop: 60, gap: 12 }}>
          <T v="display" color={colors.nightText}>{room.data.name}</T>
          {room.data.description ? <T color={colors.nightSoft}>{room.data.description}</T> : null}
          <T color={colors.nightMuted}>Public room · {members.data?.length ?? 0} members</T>
          {room.data.rules ? <T v="caption" color={colors.nightMuted}>Rules: {room.data.rules}</T> : null}
          <Button title="Join this room" kind="light" loading={busy} onPress={() => run(() => rpc('join_public_room', { p_room: id }).then(() => qc.invalidateQueries({ queryKey: qk.roomMembers(id) })))} />
          <Button title="Back" kind="nightGhost" onPress={() => router.back()} />
        </View>
      </Screen>
    );
  }

  return (
    <RoomView
      name={room.data.name}
      subtitle={`${room.data.visibility === 'public' ? 'Public' : 'Private'} · ${people.filter((p) => p.status !== 'away').length} here`}
      phase={phase}
      clock={session ? formatClock(remainingMs(session, now)) : '00:00'}
      progress={session ? focusProgress(session, now) : 0}
      sessionLabel={session ? `Focus ${session.sequence_no} · ${Math.round(session.duration_seconds / 60)} min` : ''}
      groupObjective={session?.objective ?? ''}
      durationSeconds={session?.duration_seconds ?? 0}
      inSession={inSession}
      myObjective={mine?.objective ?? ''}
      phoneAway={phoneAway}
      phoneMode={(mine?.phone_away_mode as 'screen_time' | 'honor' | null) ?? null}
      lockAvailable={Focus.isLockSupported()}
      lockPolicy={policy}
      myLockText={mine ? lockLabel({ mode: mine.phone_away_mode, scope: mine.lock_scope, blocked: mine.lock_blocked_count }) : undefined}
      myGoalStatus={(mine?.goal_status as GoalStatus | null | undefined) ?? null}
      myClaimProgress={mine?.goal_status === 'pending' ? `${myApprovals} of ${goalThreshold(othersInSession)} confirmations` : undefined}
      peerCheck={needsPeerConfirmation({ inRoom: true, othersInSession, confirmation: (room.data.goal_confirmation as GoalConfirmation) ?? 'peer' })}
      claims={(claims.data ?? []).map((c) => ({
        sessionId: c.session_id,
        userId: c.user_id,
        name: c.display_name?.trim() || c.username,
        objective: c.objective,
        approvals: c.approvals,
        needed: c.needed,
      }))}
      onConfirmGoal={(sid, userId, approve) => run(() => rpc('confirm_goal', { p_session: sid, p_user: userId, p_approve: approve }))}
      weekly={roomWeek ? { label: roomWeek.label, fraction: roomWeek.fraction, hasTarget: !!week.data?.target_minutes } : undefined}
      film={{ available: Focus.isAvailable(), on: filming, preview: <Focus.CameraPreview mirrored style={{ height: 180, borderRadius: 18, overflow: 'hidden', marginVertical: 4 }} /> }}
      canMakeRecap={Focus.isAvailable() && !!session && !!participants.data?.some((p) => p.clip_path)}
      reported={!!mine?.reported_at}
      people={people}
      lines={lines}
      busy={busy}
      canStart={phase === 'idle' || phase === 'done'}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      onInvite={invite}
      onSettings={() => router.push(`/room/settings/${id}`)}
      onStart={(seconds, objective) => run(() => rpc('start_session', { p_room: id, p_duration_seconds: seconds, p_objective: '' }).then((s) => objective && rpc('set_session_objective', { p_session: (s as { id: string }).id, p_objective: objective })))}
      onJoin={(objective) => session && run(() => rpc('join_session', { p_session: session.id, p_objective: objective }))}
      onLeave={() =>
        session &&
        Alert.alert('Leave this session?', 'It still counts if you were here for at least half of it.', [
          { text: 'Stay', style: 'cancel' },
          { text: 'Leave', style: 'destructive', onPress: () =>
              run(async () => {
                await rpc('leave_session', { p_session: session.id });
                await releaseLockFor(session.id);
                await finishClip(session.id);
              }),
          },
        ])
      }
      onObjective={setObjective}
      onTogglePhone={togglePhone}
      onEmergencyUnlock={emergencyUnlock}
      onToggleFilm={toggleFilm}
      onMakeRecap={() => session && router.push(`/recap/${session.lockin_id}`)}
      onReport={(goal) => session && run(() => rpc('report_result', { p_session: session.id, p_completed_goal: goal }))}
      onStartNext={() => run(() => rpc('start_session', { p_room: id, p_duration_seconds: session?.duration_seconds ?? room.data!.default_duration_seconds, p_objective: session?.objective ?? '' }))}
      onSend={(text) =>
        run(async () => {
          const { error } = await supabase.from('room_messages').insert({ room_id: id, user_id: uid, body: text, kind: phase === 'break' ? 'chat' : 'status' });
          if (error) throw new Error(error.message);
          await qc.invalidateQueries({ queryKey: qk.messages(id) });
        })
      }
    />
  );
}
