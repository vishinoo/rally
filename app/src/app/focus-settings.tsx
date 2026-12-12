import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, AppState, Linking, View } from 'react-native';

import * as Focus from '../../modules/rally-focus';
import { hoursToTargetMinutes, selectionSummary, weekProgress, type LockMode } from '@/core/goals';
import { useAuth, useUserId } from '@/lib/auth';
import { qk, useWeeklyProgress } from '@/lib/queries';
import { friendlyError, supabase } from '@/lib/supabase';
import { Button, Card, Chip, Field, Pill, ProgressBar, Row, Screen, SectionHeader, Segmented, T } from '@/ui/kit';
import { colors } from '@/ui/theme';

const TARGET_PRESETS = [5, 10, 15, 20, 30];

/** Weekly target, and what the phone lock blocks. */
export default function FocusSettings() {
  const uid = useUserId();
  const qc = useQueryClient();
  const { profile, refreshProfile } = useAuth();
  const week = useWeeklyProgress();
  const [custom, setCustom] = useState('');
  const [saving, setSaving] = useState(false);

  const [auth, setAuth] = useState(Focus.getAuthorizationStatus());
  const [mode, setMode] = useState<LockMode>(Focus.getPreferredMode());
  const [counts, setCounts] = useState(() => ({ block: Focus.getSelectionCounts('block'), allow: Focus.getSelectionCounts('allow') }));
  const [version, setVersion] = useState(0);

  // Screen Time access can be turned off in Settings while Rally is in the background.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') setAuth(Focus.getAuthorizationStatus());
    });
    return () => sub.remove();
  }, []);

  const target = profile?.weekly_goal_minutes ?? null;
  const progress = weekProgress(week.data?.minutes ?? 0, target);
  const locked = Focus.getLockState().locked;

  async function saveTarget(minutes: number | null) {
    setSaving(true);
    const { error } = await supabase.from('profiles').update({ weekly_goal_minutes: minutes }).eq('id', uid);
    setSaving(false);
    if (error) return Alert.alert('Could not save', friendlyError(error));
    setCustom('');
    await refreshProfile();
    qc.invalidateQueries({ queryKey: qk.weekly() });
  }

  async function connect() {
    const s = await Focus.requestAuthorization();
    setAuth(s);
    if (s === 'denied') {
      Alert.alert('Screen Time is off for Rally', 'Turn it on in Settings › Screen Time › Apps with Screen Time Access.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Open Settings', onPress: () => Linking.openSettings() },
      ]);
    }
  }

  async function pick(which: LockMode) {
    try {
      const c = await Focus.pickApps(which);
      setCounts((prev) => ({ ...prev, [which]: c }));
      setVersion((v) => v + 1);
      if (which === 'block' && c.apps > Focus.MAX_SHIELDED_APPS) {
        Alert.alert('That’s a lot of apps', `iOS blocks up to ${Focus.MAX_SHIELDED_APPS} individual apps. Pick a category (like Social or Games) to cover the rest.`);
      }
    } catch (e) {
      Alert.alert('Couldn’t open the app picker', e instanceof Error ? e.message : undefined);
    }
  }

  function chooseMode(m: LockMode) {
    setMode(m);
    Focus.setPreferredMode(m);
  }

  return (
    <Screen>
      <Button title="Back" kind="ghost" onPress={() => router.back()} style={{ alignSelf: 'flex-start', minHeight: 40 }} />
      <T v="title">Focus & goals</T>

      {/* weekly target */}
      <SectionHeader title="Weekly target" />
      <Card style={{ gap: 10 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="label">{progress.label}</T>
          {progress.done ? <Pill label="Hit it" bg={colors.sage} /> : null}
        </Row>
        {target ? <ProgressBar value={progress.fraction} /> : null}
        <T v="caption" color={colors.muted}>
          Counted from sessions you finish, measured by Rally’s server (you need to be there for at least half of a session). Resets Monday.
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {TARGET_PRESETS.map((h) => (
            <Chip key={h} label={`${h}h`} selected={target === h * 60} onPress={() => saveTarget(h * 60)} />
          ))}
          <Chip label="No target" selected={!target} onPress={() => saveTarget(null)} />
        </View>
        <Row gap={8}>
          <View style={{ flex: 1 }}>
            <Field label="Custom hours" keyboardType="number-pad" value={custom} onChangeText={setCustom} placeholder="e.g. 12" />
          </View>
          <Button
            title="Set"
            kind="secondary"
            loading={saving}
            disabled={hoursToTargetMinutes(Number(custom)) === null}
            onPress={() => saveTarget(hoursToTargetMinutes(Number(custom)))}
            style={{ minHeight: 46, alignSelf: 'flex-end' }}
          />
        </Row>
        {week.data ? (
          <T v="caption" color={colors.muted}>
            This week: {week.data.sessions ?? 0} sessions · {week.data.locked_sessions ?? 0} with your phone locked · {week.data.goals_done ?? 0} goals finished
            {week.data.goals_confirmed ? ` (${week.data.goals_confirmed} confirmed by your room)` : ''}
          </T>
        ) : null}
      </Card>

      {/* phone lock */}
      <SectionHeader title="Phone lock" />
      {!Focus.isLockSupported() ? (
        <Card>
          <T color={colors.muted}>
            {Focus.isAvailable()
              ? 'This test build doesn’t include the phone lock yet (it needs Apple’s Screen Time approval). You can still mark your phone as put down.'
              : 'The phone lock needs the Rally iPhone app build. In this preview you can still mark your phone as put down.'}
          </T>
        </Card>
      ) : auth !== 'approved' ? (
        <Card style={{ gap: 10 }}>
          <T v="label">Let Rally lock apps while you study</T>
          <T v="caption" color={colors.muted}>
            Rally uses Apple’s Screen Time to block apps during a session and unlocks them automatically when it ends. Apple never tells Rally which apps you use.
          </T>
          <Button title={auth === 'denied' ? 'Turn on in Settings' : 'Turn on Screen Time access'} onPress={auth === 'denied' ? () => Linking.openSettings() : connect} />
        </Card>
      ) : (
        <>
          <Segmented
            value={mode}
            onChange={chooseMode}
            options={[
              { value: 'block', label: 'Block my list' },
              { value: 'allow', label: 'Strict' },
            ]}
          />
          {mode === 'block' ? (
            <Card style={{ gap: 10 }}>
              <T v="label">Blocked during sessions</T>
              <T v="caption" color={colors.muted}>
                Only these are blocked: say Instagram, TikTok, YouTube and games. Everything else keeps working.
              </T>
              <Focus.SelectedApps mode="block" version={version} style={{ height: counts.block.apps + counts.block.categories + counts.block.webDomains ? 48 : 0 }} />
              <T v="caption" color={colors.ink2}>{selectionSummary(counts.block)}</T>
              <Button title={counts.block.apps + counts.block.categories + counts.block.webDomains ? 'Change blocked apps' : 'Choose apps to block'} onPress={() => pick('block')} />
            </Card>
          ) : (
            <Card style={{ gap: 10 }}>
              <T v="label">Allowed during sessions</T>
              <T v="caption" color={colors.muted}>
                Everything is blocked except Phone, Rally and the apps you allow here, like Notes, a calculator or your music.
              </T>
              <Focus.SelectedApps mode="allow" version={version} style={{ height: counts.allow.apps + counts.allow.categories + counts.allow.webDomains ? 48 : 0 }} />
              <T v="caption" color={colors.ink2}>{selectionSummary(counts.allow)}</T>
              <Button title="Choose allowed apps" kind="secondary" disabled={locked} onPress={() => pick('allow')} />
            </Card>
          )}
          {locked ? (
            <T v="caption" color={colors.muted}>
              A lock is running. You can add apps to your block list now, but not remove any, and the allowed list is fixed until it ends.
            </T>
          ) : null}
          <T v="caption" color={colors.muted}>
            Rooms can require Strict. Then Rally locks everything except your allowed apps for that room’s sessions. Your lists stay on this phone; your room only sees how many apps you blocked, or “everything”.
          </T>
        </>
      )}

      {/* how it's measured */}
      <SectionHeader title="How goals are checked" />
      <Card style={{ gap: 8 }}>
        <T v="caption" color={colors.ink2}>• Focus time and sessions are measured by the server from when you joined and left. Nothing is self-reported.</T>
        <T v="caption" color={colors.ink2}>• Phone-away points need a Screen Time lock you didn’t unlock early.</T>
        <T v="caption" color={colors.ink2}>• When you say you finished your session goal, the people in that session confirm it: 30 points when confirmed, 15 if nobody answers within 12 hours, 10 for a solo check-in, nothing if they dispute it.</T>
        <T v="caption" color={colors.ink2}>• Challenges use the check their creator picked: measured, written, photo, or a vote.</T>
      </Card>
    </Screen>
  );
}
