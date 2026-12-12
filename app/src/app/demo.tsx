import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { POINTS, POINTS_EXPLAINER } from '@/core/points';
import { focusProgress, formatClock, formatDuration, phaseOf, remainingMs, type SessionTimes } from '@/core/timer';
import { DEMO_CHALLENGES, DEMO_LINES, DEMO_ME_ID, DEMO_NOTIFICATIONS, DEMO_SCHOOL, DEMO_USERS, demoLeaderboard } from '@/features/demo-data';
import { RoomView, type RoomLine, type RoomPerson } from '@/features/room-view';
import { useAuth } from '@/lib/auth';
import { useNow } from '@/lib/use-now';
import { Avatar, AvatarStack, Button, Card, DemoBadge, Divider, Pill, Row, Screen, SectionHeader, Segmented, T } from '@/ui/kit';
import { colors } from '@/ui/theme';

type Tab = 'room' | 'challenges' | 'ranks' | 'inbox';
const BREAK_SECONDS = 5 * 60;

function newSession(seconds: number, startedSecondsAgo = 0): SessionTimes {
  const start = Date.now() - startedSecondsAgo * 1000;
  return {
    status: 'active',
    starts_at: new Date(start).toISOString(),
    ends_at: new Date(start + seconds * 1000).toISOString(),
    break_ends_at: new Date(start + (seconds + BREAK_SECONDS) * 1000).toISOString(),
    duration_seconds: seconds,
  };
}

/** Demo mode: everything here is local, fictional and labelled. Nothing is saved. */
export default function Demo() {
  const { session: authSession } = useAuth();
  const [tab, setTab] = useState<Tab>('room');
  const [inRoom, setInRoom] = useState(false);
  // A session already running with Priya, Maya and Theo, 12 minutes in.
  const [session, setSession] = useState<SessionTimes | null>(() => newSession(50 * 60, 12 * 60));
  const [joined, setJoined] = useState(false);
  const [objective, setObjective] = useState('');
  const [phoneAway, setPhoneAway] = useState(false);
  const [reported, setReported] = useState<boolean | null>(null);
  const [lines, setLines] = useState<RoomLine[]>(DEMO_LINES);
  const [me, setMe] = useState({ points: 120, sessions: 4, focus: 4 * 50 * 60 });
  const now = useNow(1000);

  const phase = session ? phaseOf(session, now) : 'done';
  const roomPhase = phase === 'done' ? 'idle' : phase;

  const people: RoomPerson[] = [
    ...(joined ? [{ id: DEMO_ME_ID, name: 'You', status: roomPhase === 'focus' ? 'studying' : reported !== null ? 'finished' : 'break', goal: objective, phoneAway, completedGoal: reported, isMe: true } as RoomPerson] : []),
    ...DEMO_USERS.slice(0, 4).map((u, i): RoomPerson => ({
      id: u.id,
      name: u.name,
      status: i === 3 ? 'away' : roomPhase === 'focus' ? 'studying' : roomPhase === 'break' ? (i < 2 ? 'finished' : 'break') : 'away',
      goal: u.goal,
      phoneAway: i < 2,
      completedGoal: roomPhase === 'break' && i < 2 ? true : null,
      isMe: false,
    })),
  ];

  function addLine(text: string) {
    setLines((ls) => [{ id: String(Date.now()), who: 'You', text, ago: 'now' }, ...ls]);
  }

  if (inRoom) {
    return (
      <RoomView
        demo
        name="Orgo Lock-In"
        subtitle={`${DEMO_SCHOOL} · 5 members`}
        phase={roomPhase}
        clock={session ? formatClock(remainingMs(session, now)) : '00:00'}
        progress={session ? focusProgress(session, now) : 0}
        sessionLabel={session ? `${Math.round(session.duration_seconds / 60)} min focus` : ''}
        groupObjective="Problem set 6 before Friday"
        durationSeconds={session?.duration_seconds ?? 0}
        inSession={joined && roomPhase !== 'idle'}
        myObjective={objective}
        phoneAway={phoneAway}
        phoneMode={phoneAway ? 'honor' : null}
        lockAvailable={false}
        reported={reported !== null}
        people={people}
        lines={lines}
        canStart={roomPhase === 'idle'}
        onBack={() => setInRoom(false)}
        onInvite={() => Alert.alert('Demo room', 'Invites are off in the demo. Create an account to invite real friends.')}
        onStart={(seconds, obj) => {
          setSession(newSession(seconds));
          setJoined(true);
          setObjective(obj);
          setReported(null);
          setPhoneAway(false);
          addLine(`started a ${formatDuration(seconds)} session`);
        }}
        onJoin={(obj) => {
          setJoined(true);
          setObjective(obj);
          addLine('joined the session');
        }}
        onLeave={() => {
          setJoined(false);
          setPhoneAway(false);
          addLine('left the session');
        }}
        onObjective={setObjective}
        onTogglePhone={() => {
          setPhoneAway((x) => !x);
          if (!phoneAway) addLine('locked 3 distracting apps');
        }}
        onEmergencyUnlock={() => setPhoneAway(false)}
        onReport={(goal) => {
          setReported(goal);
          const earned = POINTS.sessionCompleted + (goal ? POINTS.goalConfirmed : 0);
          setMe((m) => ({ points: m.points + earned, sessions: m.sessions + 1, focus: m.focus + (session?.duration_seconds ?? 0) }));
          if (goal && objective) addLine(`finished “${objective}”`);
          Alert.alert(`+${earned} demo points`, 'In the real app, phone lock adds 15 more. Demo points are not saved.');
        }}
        onStartNext={() => {
          const secs = session?.duration_seconds ?? 50 * 60;
          setSession(newSession(secs));
          setReported(null);
          setPhoneAway(false);
          addLine(`started a ${formatDuration(secs)} session`);
        }}
        onSend={addLine}
        onEndSoon={() => session && setSession({ ...session, ends_at: new Date(Date.now() + 3000).toISOString(), break_ends_at: new Date(Date.now() + 3000 + BREAK_SECONDS * 1000).toISOString() })}
      />
    );
  }

  const board = demoLeaderboard(me.points, me.sessions, me.focus);

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <Button title={authSession ? 'Close' : 'Leave demo'} kind="ghost" style={{ minHeight: 40 }} onPress={() => (router.canGoBack() ? router.back() : router.replace('/welcome'))} />
        <DemoBadge />
      </Row>
      <T v="title">A look around</T>
      <T color={colors.ink2}>Sample people at a made-up school. Nothing here is real or saved, and it never mixes with your account.</T>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'room', label: 'Room' },
          { value: 'challenges', label: 'Challenges' },
          { value: 'ranks', label: 'Ranks' },
          { value: 'inbox', label: 'Inbox' },
        ]}
      />

      {tab === 'room' ? (
        <>
          <Card tone="dark" onPress={() => setInRoom(true)} accessibilityLabel="Open the demo room" style={{ gap: 10 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T v="heading" color={colors.cream}>Orgo Lock-In</T>
              <Pill label={roomPhase === 'focus' ? `Live · ${formatClock(session ? remainingMs(session, now) : 0)}` : roomPhase === 'break' ? 'On break' : 'Quiet'} bg="#2C3A2F" fg={colors.sage} dot={roomPhase === 'focus' ? colors.studying : undefined} />
            </Row>
            <T v="caption" color={colors.nightMuted}>Priya, Maya and Theo are studying. Tap to join them.</T>
            <AvatarStack people={DEMO_USERS.slice(0, 4).map((u) => ({ id: u.id, name: u.name }))} />
          </Card>
          <Button title="Join the demo room" onPress={() => setInRoom(true)} />
          <T v="caption" color={colors.muted}>Try starting a session, setting a goal and putting your phone away. “Skip to break” jumps ahead so you can see the check-in.</T>
        </>
      ) : null}

      {tab === 'challenges' ? (
        <>
          {DEMO_CHALLENGES.map((c) => (
            <Card key={c.id} style={{ gap: 6 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Pill label={c.format} />
                <T v="caption" color={colors.muted}>{c.deadlineDays} days left · {c.reward} pts</T>
              </Row>
              <T v="heading">{c.title}</T>
              <T v="caption" color={colors.ink2}>{c.verification}</T>
              <T v="caption" color={colors.forest}>{c.progress}</T>
              <AvatarStack size={28} backdrop={colors.card} people={c.people.map((id) => ({ id, name: DEMO_USERS.find((x) => x.id === id)?.name ?? '' }))} />
            </Card>
          ))}
          <T v="caption" color={colors.muted}>Challenges are checked by tracked focus time, a written note, a photo, or a vote from the group. Points have no cash value.</T>
        </>
      ) : null}

      {tab === 'ranks' ? (
        <>
          <SectionHeader title="This week · friends" />
          <Card style={{ paddingVertical: 4 }}>
            {board.map((r, i) => (
              <View key={r.user_id}>
                {i ? <Divider /> : null}
                <Row style={{ paddingVertical: 11 }}>
                  <T v="caption" color={colors.muted} style={{ width: 20 }}>{r.rank}</T>
                  <Avatar id={r.user_id} name={r.name} size={34} />
                  <View style={{ flex: 1 }}>
                    <T v="label">{r.name}</T>
                    <T v="caption" color={colors.muted}>{r.sessions} sessions · {formatDuration(r.focus_seconds)}</T>
                  </View>
                  <T v="label">{r.points}</T>
                </Row>
              </View>
            ))}
          </Card>
          {POINTS_EXPLAINER.map((l) => (
            <T key={l} v="caption" color={colors.ink2}>· {l}</T>
          ))}
        </>
      ) : null}

      {tab === 'inbox' ? (
        <Card style={{ paddingVertical: 4 }}>
          {DEMO_NOTIFICATIONS.map((n, i) => (
            <View key={n.id}>
              {i ? <Divider /> : null}
              <View style={{ paddingVertical: 12, gap: 2 }}>
                <T>{n.text}</T>
                <T v="caption" color={colors.muted}>{n.ago}</T>
              </View>
            </View>
          ))}
        </Card>
      ) : null}

      {!authSession ? <Button title="Create your account" kind="forest" onPress={() => router.replace('/welcome')} /> : null}
    </Screen>
  );
}
