import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { goalCounts, type GoalStatus, type LockPolicy } from '@/core/goals';
import { DURATION_PRESETS, formatDuration, type Phase } from '@/core/timer';
import { Avatar, Button, Card, Chip, DemoBadge, Pill, ProgressBar, Row, T } from '@/ui/kit';
import { colors, fonts, statusStyle, type PresenceStatus } from '@/ui/theme';

export interface RoomPerson {
  id: string;
  name: string;
  avatarPath?: string | null;
  status: PresenceStatus;
  goal: string;
  phoneAway: boolean;
  completedGoal: boolean | null;
  /** Server goal state; null when they haven't claimed. */
  goalStatus?: GoalStatus | null;
  /** "4 apps locked", "Everything locked", "Phone down". */
  lockText?: string;
  isMe: boolean;
}

/** A goal someone claimed that you can confirm (you were in that session). */
export interface RoomClaim {
  sessionId: string;
  userId: string;
  name: string;
  objective: string;
  approvals: number;
  needed: number;
}

export interface RoomLine {
  id: string;
  who: string;
  text: string;
  ago: string;
}

export interface RoomViewProps {
  name: string;
  subtitle: string;
  demo?: boolean;
  phase: Phase | 'idle';
  clock: string;
  progress: number;
  sessionLabel: string;
  groupObjective: string;
  durationSeconds: number;
  inSession: boolean;
  myObjective: string;
  phoneAway: boolean;
  /** 'screen_time' = real lock, 'honor' = phone down (not locked), null = not set */
  phoneMode: 'screen_time' | 'honor' | null;
  lockAvailable: boolean;
  /** 'strict' rooms lock everything except allowed apps. */
  lockPolicy?: LockPolicy;
  /** What your lock blocks, shown while it runs. */
  myLockText?: string;
  /** Your claim's state after checking in. */
  myGoalStatus?: GoalStatus | null;
  /** e.g. "1 of 2 confirmations" while pending. */
  myClaimProgress?: string;
  /** "Yes" will need the others to confirm (room set to peer, others present). */
  peerCheck?: boolean;
  claims?: RoomClaim[];
  onConfirmGoal?: (sessionId: string, userId: string, approve: boolean) => void;
  weekly?: { label: string; fraction: number; hasTarget: boolean };
  film?: { available: boolean; on: boolean; preview?: React.ReactNode };
  canMakeRecap?: boolean;
  reported: boolean;
  people: RoomPerson[];
  lines: RoomLine[];
  busy?: boolean;
  canStart: boolean;
  onBack: () => void;
  onInvite: () => void;
  onSettings?: () => void;
  onStart: (seconds: number, objective: string) => void;
  onJoin: (objective: string) => void;
  onLeave: () => void;
  onObjective: (text: string) => void;
  onTogglePhone: () => void;
  onEmergencyUnlock: () => void;
  onToggleFilm?: () => void;
  onMakeRecap?: () => void;
  onReport: (completedGoal: boolean, phoneKept: boolean | null) => void;
  onStartNext: () => void;
  onSend: (text: string) => void;
  /** Solo sessions have no one to talk to. */
  hideChat?: boolean;
  onEndSoon?: () => void; // demo only
}

export function RoomView(p: RoomViewProps) {
  const [objective, setObjective] = useState(p.myObjective);
  const [draft, setDraft] = useState('');
  const [picker, setPicker] = useState(false);
  const [custom, setCustom] = useState('');
  const [goalAnswer, setGoalAnswer] = useState<boolean | null>(null);

  const [seenObjective, setSeenObjective] = useState(p.myObjective);
  if (seenObjective !== p.myObjective) {
    setSeenObjective(p.myObjective);
    setObjective(p.myObjective);
  }
  const [seenPhase, setSeenPhase] = useState(p.phase);
  if (seenPhase !== p.phase) {
    setSeenPhase(p.phase);
    if (p.phase !== 'break') setGoalAnswer(null);
  }

  const customSeconds = Math.round(Number(custom) * 60);
  const customValid = Number.isFinite(customSeconds) && customSeconds >= 60 && customSeconds <= 14400;
  const finishers = p.people.filter((x) => (x.goalStatus !== undefined ? goalCounts(x.goalStatus) : x.completedGoal));
  const goalMark = (x: RoomPerson) =>
    x.goalStatus === 'pending' ? '… ' : x.goalStatus === 'disputed' ? '✕ ' : (x.goalStatus !== undefined ? goalCounts(x.goalStatus) : x.completedGoal) ? '✓ ' : '';
  const myResult = (() => {
    switch (p.myGoalStatus) {
      case 'pending': return `Waiting for your room to confirm${p.myClaimProgress ? ` · ${p.myClaimProgress}` : ''}.`;
      case 'confirmed': return 'Your room confirmed your goal. +30 points.';
      case 'unverified': return 'Nobody answered in time. +15 points.';
      case 'disputed': return 'Your room didn’t confirm this one. No goal points.';
      case 'self': return 'Checked in. +10 points.';
      default: return 'Checked in. Points are on your profile.';
    }
  })();

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.night }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: 48, gap: 16 }}>
          {/* header */}
          <Row>
            <IconButton icon="chevron.left" label="Back" onPress={p.onBack} />
            <View style={{ flex: 1 }}>
              <T v="title" color={colors.nightText} style={{ fontSize: 24, lineHeight: 28 }} numberOfLines={1}>{p.name}</T>
              <Row gap={6}>
                <T v="caption" color={colors.nightMuted}>{p.subtitle}</T>
                {p.demo ? <DemoBadge /> : null}
              </Row>
            </View>
            {p.onSettings ? <IconButton icon="slider.horizontal.3" label="Room settings" onPress={p.onSettings} /> : null}
            <IconButton icon="person.badge.plus" label="Invite friends" onPress={p.onInvite} />
          </Row>

          {/* timer card */}
          <Card tone="night" style={{ borderRadius: 28, paddingVertical: 28, alignItems: 'center' }}>
            {p.phase === 'focus' ? (
              <>
                <Pill label={p.sessionLabel} bg="#2C3A2F" fg={colors.sage} dot={colors.studying} />
                <T
                  accessibilityRole="timer"
                  accessibilityLabel={`${p.clock} remaining`}
                  style={{ fontFamily: fonts.serif, fontSize: 96, lineHeight: 104, color: colors.nightText, fontVariant: ['tabular-nums'], marginTop: 14 }}>
                  {p.clock}
                </T>
                {p.groupObjective ? (
                  <T v="caption" color={colors.nightMuted} style={{ textAlign: 'center' }}>Group goal: <T v="caption" color={colors.nightText}>{p.groupObjective}</T></T>
                ) : null}
                <View style={{ alignSelf: 'stretch', marginTop: 18 }}>
                  <ProgressBar value={p.progress} color={colors.brass} track={colors.nightLine} height={4} />
                </View>
                <T v="caption" color={colors.faint} style={{ marginTop: 10 }}>Break together when this reaches zero</T>
                <View style={{ alignSelf: 'stretch', gap: 10, marginTop: 20 }}>
                  {p.inSession ? (
                    <>
                      {p.phoneAway && p.phoneMode === 'screen_time' ? (
                        <>
                          <Pill label={`${p.myLockText ?? 'Other apps locked'} until the break`} bg="#2C3A2F" fg={colors.sage} />
                          <Button
                            title="Hold 3s for emergency unlock"
                            kind="nightGhost"
                            delayLongPress={3000}
                            onPress={() => {}}
                            onLongPress={p.onEmergencyUnlock}
                            accessibilityHint="Unlocks your apps early. You lose the phone-away points and your room is told."
                          />
                        </>
                      ) : (
                        <Button
                          title={
                            p.phoneAway
                              ? 'Phone down · not locked'
                              : p.lockAvailable
                                ? p.lockPolicy === 'strict'
                                  ? 'Lock everything (strict room)'
                                  : 'Lock my distracting apps'
                                : 'Put my phone down'
                          }
                          kind="light"
                          style={{ backgroundColor: p.phoneAway ? colors.sage : colors.paper }}
                          onPress={p.onTogglePhone}
                        />
                      )}
                      {p.film?.available ? (
                        <>
                          {p.film.on ? p.film.preview : null}
                          <Button
                            title={p.film.on ? 'Filming your timelapse · stop' : 'Film my timelapse'}
                            kind="nightGhost"
                            onPress={p.onToggleFilm ?? (() => {})}
                          />
                        </>
                      ) : null}
                      <Button title="Leave session" kind="nightGhost" onPress={p.onLeave} />
                    </>
                  ) : (
                    <Button title="Join this session" kind="light" loading={p.busy} onPress={() => p.onJoin(objective)} />
                  )}
                  {p.onEndSoon ? <Button title="Skip to break (demo only)" kind="nightGhost" onPress={p.onEndSoon} /> : null}
                </View>
              </>
            ) : p.phase === 'break' ? (
              <>
                <Pill label={`Break · ${p.clock} left`} bg={colors.cream} fg={colors.ink} />
                <T v="title" color={colors.nightText} style={{ fontSize: 40, lineHeight: 44, marginTop: 14, textAlign: 'center' }}>
                  {finishers.length ? 'Nice work, everyone.' : 'Break time.'}
                </T>
                <T v="caption" color={colors.nightMuted} style={{ textAlign: 'center' }}>
                  {finishers.length ? `${finishers.map((f) => f.name.split(' ')[0]).join(', ')} finished their goal` : 'Stretch, refill your water, check in below.'}
                </T>
                {p.inSession && !p.reported ? (
                  <View style={{ alignSelf: 'stretch', gap: 10, marginTop: 18, backgroundColor: colors.night, borderRadius: 18, padding: 14 }}>
                    <T v="caption" color={colors.nightMuted}>Did you finish “{p.myObjective || 'your goal'}”?</T>
                    <Row gap={8}>
                      <Choice label="Yes" on={goalAnswer === true} onPress={() => setGoalAnswer(true)} />
                      <Choice label="Not yet" on={goalAnswer === false} onPress={() => setGoalAnswer(false)} />
                    </Row>
                    {goalAnswer === true ? (
                      <T v="caption" color={colors.faint}>
                        {p.peerCheck ? 'The others in this session will confirm it. Confirmed goals earn 30 points.' : 'Self check-in: 10 points.'}
                      </T>
                    ) : null}
                    {p.phoneMode === 'screen_time' ? (
                      <T v="caption" color={colors.faint}>Your phone lock is checked automatically.</T>
                    ) : null}
                    <Button
                      title="Check in"
                      kind="light"
                      loading={p.busy}
                      disabled={goalAnswer === null}
                      onPress={() => p.onReport(!!goalAnswer, null)}
                    />
                  </View>
                ) : p.reported ? (
                  <T v="caption" color={p.myGoalStatus === 'disputed' ? colors.onBreak : colors.sage} style={{ marginTop: 12, textAlign: 'center' }}>{myResult}</T>
                ) : null}
                <Button title="Start next session together" kind="forest" loading={p.busy} style={{ alignSelf: 'stretch', marginTop: 12 }} onPress={p.onStartNext} />
                {p.canMakeRecap && p.onMakeRecap ? (
                  <Button title="Make our timelapse recap" kind="nightGhost" style={{ alignSelf: 'stretch', marginTop: 10 }} onPress={p.onMakeRecap} />
                ) : null}
              </>
            ) : (
              <>
                <T v="title" color={colors.nightText} style={{ fontSize: 36, lineHeight: 40, textAlign: 'center' }}>Ready when you are.</T>
                <T v="caption" color={colors.nightMuted} style={{ textAlign: 'center', marginTop: 4 }}>
                  Start a session. Everyone here sees the same clock.
                </T>
                {p.canStart ? (
                  picker ? (
                    <View style={{ alignSelf: 'stretch', gap: 12, marginTop: 18 }}>
                      <Row gap={8} style={{ flexWrap: 'wrap' }}>
                        {DURATION_PRESETS.map((d) => (
                          <Chip key={d.seconds} dark label={d.label} onPress={() => p.onStart(d.seconds, objective)} />
                        ))}
                      </Row>
                      <Row gap={8}>
                        <TextInput
                          accessibilityLabel="Custom minutes"
                          placeholder="Custom minutes"
                          placeholderTextColor={colors.faint}
                          keyboardType="number-pad"
                          value={custom}
                          onChangeText={setCustom}
                          style={{ flex: 1, minHeight: 46, borderRadius: 12, paddingHorizontal: 12, color: colors.nightText, backgroundColor: colors.night, borderWidth: 1, borderColor: colors.nightLine, fontFamily: fonts.sans, fontSize: 15 }}
                        />
                        <Button title="Start" kind="light" disabled={!customValid} onPress={() => p.onStart(customSeconds, objective)} style={{ minHeight: 46 }} />
                      </Row>
                    </View>
                  ) : (
                    <Button title="Start a session" kind="light" loading={p.busy} style={{ alignSelf: 'stretch', marginTop: 18 }} onPress={() => setPicker(true)} />
                  )
                ) : null}
              </>
            )}
          </Card>

          {/* room's week */}
          {p.weekly ? (
            <View style={{ gap: 6, paddingHorizontal: 4 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T v="caption" color={colors.nightMuted}>{p.weekly.hasTarget ? 'Room goal this week' : 'This week'}</T>
                <T v="caption" color={colors.nightText}>{p.weekly.label}</T>
              </Row>
              {p.weekly.hasTarget ? <ProgressBar value={p.weekly.fraction} color={colors.sage} track={colors.nightLine} height={4} /> : null}
            </View>
          ) : null}

          {/* goals waiting on me */}
          {p.claims?.length && p.onConfirmGoal ? (
            <Card tone="night" style={{ gap: 12 }}>
              <T v="caption" color={colors.nightMuted}>You were there. Did they finish?</T>
              {p.claims.map((c) => (
                <View key={`${c.sessionId}:${c.userId}`} style={{ gap: 8 }}>
                  <T color={colors.nightText} style={{ fontSize: 14 }}>
                    <T v="label" color={colors.nightText} style={{ fontSize: 14 }}>{c.name}</T> says they finished “{c.objective || 'their goal'}”
                  </T>
                  <Row gap={8}>
                    <Button title="Confirm" kind="light" style={{ flex: 1, minHeight: 40 }} disabled={p.busy} onPress={() => p.onConfirmGoal!(c.sessionId, c.userId, true)} />
                    <Button title="Not really" kind="nightGhost" style={{ flex: 1, minHeight: 40 }} disabled={p.busy} onPress={() => p.onConfirmGoal!(c.sessionId, c.userId, false)} />
                  </Row>
                  <T v="caption" color={colors.faint}>{c.approvals} of {c.needed} confirmations</T>
                </View>
              ))}
            </Card>
          ) : null}

          {/* my objective */}
          <Card tone="night">
            <T v="caption" color={colors.nightMuted}>Your goal this session</T>
            <Row gap={8} style={{ marginTop: 8 }}>
              <TextInput
                accessibilityLabel="Your goal this session"
                value={objective}
                onChangeText={setObjective}
                onEndEditing={() => objective !== p.myObjective && p.onObjective(objective.trim())}
                placeholder="e.g. Problems 7.12 – 7.20"
                placeholderTextColor={colors.faint}
                maxLength={140}
                returnKeyType="done"
                style={{ flex: 1, minHeight: 46, borderRadius: 12, paddingHorizontal: 12, color: colors.nightText, backgroundColor: colors.night, borderWidth: 1, borderColor: colors.nightLine, fontFamily: fonts.sans, fontSize: 15 }}
              />
            </Row>
            <T v="caption" color={colors.faint} style={{ marginTop: 8 }}>
              {p.inSession ? 'Saved when you finish typing. Your room sees it.' : 'Used when you start or join the next session.'}
            </T>
          </Card>

          {/* people */}
          <T v="caption" color={colors.nightMuted} style={{ marginLeft: 4 }}>
            In the room · {p.people.filter((x) => x.status !== 'away').length} here
          </T>
          <Card tone="night" style={{ paddingVertical: 4 }}>
            {p.people.map((x, i) => (
              <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderColor: '#2E2F2B' }}>
                <Avatar id={x.id} name={x.name} path={x.avatarPath} size={40} status={x.status} backdrop={colors.nightCard} />
                <View style={{ flex: 1 }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <T v="label" color={colors.nightText}>{x.isMe ? 'You' : x.name}</T>
                    <T v="caption" color={statusStyle[x.status].text}>
                      {x.phoneAway && x.status === 'studying' ? x.lockText || 'Phone away' : statusStyle[x.status].label}
                    </T>
                  </Row>
                  <T v="caption" color={colors.nightMuted} numberOfLines={1}>
                    {goalMark(x)}{x.goal || 'No goal set'}
                  </T>
                </View>
              </View>
            ))}
          </Card>

          {/* activity + status updates */}
          {p.hideChat ? null : (
            <>
          <T v="caption" color={colors.nightMuted} style={{ marginLeft: 4 }}>{p.phase === 'break' ? 'Break chat' : 'Activity'}</T>
          <Card tone="night" style={{ gap: 12 }}>
            {p.lines.length === 0 ? <T v="caption" color={colors.nightMuted}>Nothing yet. Say what you’re working on.</T> : null}
            {p.lines.slice(0, 12).map((l) => (
              <T key={l.id} color={colors.nightSoft} style={{ fontSize: 14 }}>
                <T v="label" color={colors.nightText} style={{ fontSize: 14 }}>{l.who}</T> {l.text} <T v="caption" color={colors.faint}>· {l.ago}</T>
              </T>
            ))}
            <Row gap={8}>
              <TextInput
                accessibilityLabel={p.phase === 'break' ? 'Message the room' : 'Quick status update'}
                value={draft}
                onChangeText={setDraft}
                placeholder={p.phase === 'break' ? 'Say something…' : 'Quick update…'}
                placeholderTextColor={colors.faint}
                maxLength={280}
                style={{ flex: 1, minHeight: 46, borderRadius: 12, paddingHorizontal: 12, color: colors.nightText, backgroundColor: colors.night, borderWidth: 1, borderColor: colors.nightLine, fontFamily: fonts.sans, fontSize: 14 }}
              />
              <IconButton
                icon="arrow.right"
                label="Send"
                filled
                onPress={() => {
                  const t = draft.trim();
                  if (!t) return;
                  p.onSend(t);
                  setDraft('');
                }}
              />
            </Row>
          </Card>
            </>
          )}
          {p.durationSeconds && p.phase === 'focus' ? (
            <T v="caption" color={colors.faint} style={{ textAlign: 'center' }}>
              Sessions count when you’re here for at least {formatDuration(p.durationSeconds / 2)}.
            </T>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function IconButton({ icon, label, onPress, filled }: { icon: React.ComponentProps<typeof SymbolView>['name']; label: string; onPress: () => void; filled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({
        width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
        backgroundColor: filled ? colors.forest : colors.nightRaised, opacity: pressed ? 0.7 : 1,
      })}>
      <SymbolView name={icon} size={18} tintColor={colors.nightText} />
    </Pressable>
  );
}

function Choice({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      onPress={onPress}
      style={{ flex: 1, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.sage : '#2E2F2B' }}>
      <T v="label" color={on ? colors.ink : colors.nightText} style={{ fontSize: 14 }}>{label}</T>
    </Pressable>
  );
}
