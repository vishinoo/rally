import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Alert, Pressable, RefreshControl, Share, Switch, View } from 'react-native';

import * as Focus from '../../../modules/rally-focus';
import { formatDuration } from '@/core/timer';
import { timeAgo } from '@/features/activity';
import { useAuth, useUserId } from '@/lib/auth';
import { friendUrl } from '@/lib/links';
import { useAchievements, useLedger, useWeekFocus } from '@/lib/queries';
import { friendlyError, supabase } from '@/lib/supabase';
import { nameOf } from '@/lib/types';
import { Avatar, Button, Card, Divider, Pill, Row, Screen, SectionHeader, Stat, T } from '@/ui/kit';
import { colors } from '@/ui/theme';

const LEDGER_LABELS: Record<string, string> = {
  session_completed: 'Finished a session',
  goal_confirmed: 'Hit your session goal',
  phone_away_kept: 'Phone stayed locked',
  streak_day: 'Study streak day',
  streak_week: 'Seven-day streak bonus',
  challenge_joined: 'Joined a challenge',
  challenge_completed: 'Completed a challenge',
};

function LinkRow({ icon, label, detail, onPress }: { icon: string; label: string; detail?: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
      <Row style={{ paddingVertical: 13 }}>
        <SymbolView name={icon as never} size={20} tintColor={colors.ink2} />
        <T v="label" style={{ flex: 1 }}>{label}</T>
        {detail ? <T v="caption" color={colors.muted}>{detail}</T> : null}
        <SymbolView name="chevron.right" size={13} tintColor={colors.faint} />
      </Row>
    </Pressable>
  );
}

export default function Me() {
  const uid = useUserId();
  const qc = useQueryClient();
  const { profile, refreshProfile, signOut } = useAuth();
  const week = useWeekFocus(uid);
  const achievements = useAchievements(uid);
  const ledger = useLedger(uid);
  const [refreshing, setRefreshing] = useState(false);
  const [lockStatus, setLockStatus] = useState(Focus.getAuthorizationStatus());
  const [savingRecap, setSavingRecap] = useState(false);

  if (!profile) return null;
  const name = nameOf(profile);

  async function refresh() {
    setRefreshing(true);
    await Promise.all([refreshProfile(), week.refetch(), achievements.refetch(), ledger.refetch()]);
    setRefreshing(false);
  }

  async function toggleRecap(on: boolean) {
    setSavingRecap(true);
    const { error } = await supabase.from('profiles').update({ recap_opt_in: on }).eq('id', uid);
    setSavingRecap(false);
    if (error) Alert.alert('Could not save', friendlyError(error));
    else refreshProfile();
  }

  async function setUpLock() {
    try {
      const s = lockStatus === 'approved' ? 'approved' : await Focus.requestAuthorization();
      setLockStatus(s);
      if (s === 'approved') await Focus.pickAllowedApps();
      else if (s === 'denied') Alert.alert('Screen Time is off for Rally', 'Turn it on in Settings › Screen Time › Apps with Screen Time Access.');
    } catch (e) {
      Alert.alert('Phone lock', e instanceof Error ? e.message : 'Something went wrong.');
    }
  }

  function confirmSignOut() {
    Alert.alert('Sign out?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: async () => {
          await signOut();
          qc.clear();
        },
      },
    ]);
  }

  const earned = (achievements.data ?? []).filter((a) => a.earned);

  return (
    <Screen refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      <Row style={{ alignItems: 'flex-start' }}>
        <Avatar id={profile.id} name={name} path={profile.avatar_path} size={72} />
        <View style={{ flex: 1, gap: 2 }}>
          <T v="title" style={{ fontSize: 30, lineHeight: 34 }}>{name}</T>
          <T v="caption" color={colors.muted}>@{profile.username}{profile.institution ? ` · ${profile.institution}` : ''}</T>
          {profile.bio ? <T style={{ marginTop: 6 }}>{profile.bio}</T> : null}
        </View>
      </Row>
      <Row gap={8}>
        <Button title="Edit profile" kind="secondary" style={{ flex: 1, minHeight: 44 }} onPress={() => router.push('/profile/edit')} />
        <Button
          title="Share"
          kind="secondary"
          style={{ flex: 1, minHeight: 44 }}
          onPress={() => Share.share({ message: `Study with me on Rally: ${friendUrl(String(profile.username))}` })}
        />
      </Row>

      <Row gap={10}>
        <Stat value={profile.total_points.toLocaleString()} label="Points" />
        <Stat value={`${profile.current_streak}d`} label={`Streak · best ${profile.longest_streak}d`} />
      </Row>
      <Row gap={10}>
        <Stat value={formatDuration(week.data ?? 0)} label="Focus this week" />
        <Stat value={String(profile.sessions_completed)} label="Sessions" />
      </Row>
      <T v="caption" color={colors.muted}>
        {formatDuration(profile.total_focus_seconds)} focused all time · {profile.challenges_completed} challenges completed. Points are for bragging rights only.
      </T>

      <SectionHeader title="Achievements" />
      {achievements.data ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {achievements.data.map((a) => (
            <View key={a.id} accessibilityLabel={`${a.name}${a.earned ? ', earned' : ', not yet earned'}. ${a.description}`} style={{ width: '48%', flexGrow: 1 }}>
              <Card tone={a.earned ? 'light' : 'sunk'} style={{ padding: 12, gap: 4, opacity: a.earned ? 1 : 0.6 }}>
                <T v="label">{a.name}</T>
                <T v="caption" color={colors.muted}>{a.description}</T>
              </Card>
            </View>
          ))}
        </View>
      ) : null}
      {achievements.data && earned.length === 0 ? <T v="caption" color={colors.muted}>Finish your first session to earn one.</T> : null}

      <SectionHeader title="Recent points" />
      <Card style={{ paddingVertical: 4 }}>
        {(ledger.data ?? []).length === 0 ? (
          <T color={colors.muted} style={{ paddingVertical: 12 }}>No points yet. Finish a session to earn 20.</T>
        ) : (
          ledger.data!.slice(0, 12).map((t, i) => (
            <View key={t.id}>
              {i ? <Divider /> : null}
              <Row style={{ paddingVertical: 11 }}>
                <View style={{ flex: 1 }}>
                  <T v="label">{LEDGER_LABELS[t.reason] ?? t.reason}</T>
                  <T v="caption" color={colors.muted}>{timeAgo(t.created_at)}</T>
                </View>
                <T v="label" color={colors.forest}>+{t.amount}</T>
              </Row>
            </View>
          ))
        )}
      </Card>

      <SectionHeader title="Settings" />
      <Card style={{ paddingVertical: 4 }}>
        <LinkRow icon="person.2" label="Friends" onPress={() => router.push('/friends')} />
        <Divider />
        <LinkRow icon="bell" label="Notifications" onPress={() => router.push('/notifications')} />
        <Divider />
        {Focus.isAvailable() ? (
          <>
            <LinkRow
              icon="lock.iphone"
              label="Phone lock"
              detail={lockStatus === 'approved' ? 'Choose allowed apps' : lockStatus === 'denied' ? 'Off' : 'Set up'}
              onPress={setUpLock}
            />
            <Divider />
          </>
        ) : null}
        <Row style={{ paddingVertical: 13 }}>
          <SymbolView name="film" size={20} tintColor={colors.ink2} />
          <View style={{ flex: 1 }}>
            <T v="label">Appear in group recaps</T>
            <T v="caption" color={colors.muted}>Your timelapse clips can be used in recap videos made by people you studied with.</T>
          </View>
          <Switch accessibilityLabel="Appear in group recaps" value={profile.recap_opt_in} disabled={savingRecap} onValueChange={toggleRecap} trackColor={{ true: colors.forest }} />
        </Row>
      </Card>
      {!Focus.isAvailable() ? (
        <Pill label="Phone lock and filming need the iPhone app build" />
      ) : null}

      <Button title="Sign out" kind="ghost" onPress={confirmSignOut} />
      <T v="caption" color={colors.faint} style={{ textAlign: 'center' }}>Rally · joined {new Date(profile.created_at).toLocaleDateString()}</T>
    </Screen>
  );
}
