import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Alert, Pressable, RefreshControl, Share, Switch, View } from 'react-native';

import * as Focus from '../../../modules/rally-focus';
import { weekProgress } from '@/core/goals';
import { signedPoints, winRate } from '@/core/stakes';
import { formatDuration } from '@/core/timer';
import { timeAgo } from '@/features/activity';
import { useAuth, useUserId } from '@/lib/auth';
import { friendUrl } from '@/lib/links';
import { useAchievements, useLeaderboard, useLedger, usePointsSummary, useWeeklyProgress } from '@/lib/queries';
import { friendlyError, supabase } from '@/lib/supabase';
import { nameOf } from '@/lib/types';
import { Avatar, Button, Card, Divider, Pill, ProgressBar, Row, Screen, SectionHeader, Stat, T } from '@/ui/kit';
import { colors } from '@/ui/theme';

const LEDGER_LABELS: Record<string, string> = {
  session_completed: 'Finished a session',
  goal_confirmed: 'Goal confirmed by your room',
  goal_unverified: 'Finished your goal (unconfirmed)',
  goal_self: 'Finished your goal',
  phone_away_kept: 'Phone stayed locked',
  streak_day: 'Study streak day',
  streak_week: 'Seven-day streak bonus',
  challenge_joined: 'Joined a challenge',
  challenge_completed: 'Won a challenge',
  challenge_lost: 'Missed a challenge',
  starter: 'Starter points',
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
  const week = useWeeklyProgress();
  const achievements = useAchievements(uid);
  const ledger = useLedger(uid);
  const points = usePointsSummary(!!uid);
  const board = useLeaderboard('friends', 'all');
  const rank = board.data?.find((r) => r.user_id === uid)?.rank;
  const [refreshing, setRefreshing] = useState(false);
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
        <Stat value={profile.total_points.toLocaleString()} label={points.data ? `Points · ${points.data.at_stake} at stake` : 'Points'} />
        <Stat value={`${profile.current_streak}d`} label={`Streak · best ${profile.longest_streak}d`} />
      </Row>
      <Row gap={10}>
        <Stat value={rank ? `#${rank}` : '—'} label="Rank among friends" />
        <Stat
          value={`${profile.challenges_completed}–${profile.challenges_failed}`}
          label={winRate(profile.challenges_completed, profile.challenges_failed) != null ? `Won–lost · ${winRate(profile.challenges_completed, profile.challenges_failed)}% wins` : 'Won–lost'}
        />
      </Row>
      <Row gap={10}>
        <Stat value={formatDuration((week.data?.minutes ?? 0) * 60)} label="Focus this week" />
        <Stat value={String(profile.sessions_completed)} label="Sessions" />
      </Row>
      <Card style={{ gap: 8 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="label">Weekly target</T>
          <Button title={profile.weekly_goal_minutes ? 'Change' : 'Set one'} kind="ghost" style={{ minHeight: 32, paddingHorizontal: 8 }} onPress={() => router.push('/focus-settings')} />
        </Row>
        {profile.weekly_goal_minutes ? (
          <>
            <ProgressBar value={weekProgress(week.data?.minutes ?? 0, profile.weekly_goal_minutes).fraction} />
            <T v="caption" color={colors.muted}>{weekProgress(week.data?.minutes ?? 0, profile.weekly_goal_minutes).label}</T>
          </>
        ) : (
          <T v="caption" color={colors.muted}>Pick how many hours you want to study this week. Rally measures it for you.</T>
        )}
      </Card>
      <T v="caption" color={colors.muted}>
        {formatDuration(profile.total_focus_seconds)} focused all time · {profile.challenges_completed} challenges won. Points are virtual: bragging rights only.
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
                <T v="label" color={t.amount < 0 ? colors.danger : colors.forest}>{signedPoints(t.amount)}</T>
              </Row>
            </View>
          ))
        )}
      </Card>

      <SectionHeader title="Settings" />
      <Card style={{ paddingVertical: 4 }}>
        <LinkRow icon="person.2" label="Friends" onPress={() => router.push('/friends')} />
        <Divider />
        <LinkRow icon="clock.arrow.circlepath" label="Session history" onPress={() => router.push('/history')} />
        <Divider />
        <LinkRow icon="bell" label="Notifications" onPress={() => router.push('/notifications')} />
        <Divider />
        <LinkRow
          icon="lock.iphone"
          label="Focus & phone lock"
          detail={Focus.isLockSupported() ? (Focus.getAuthorizationStatus() === 'approved' ? (Focus.getPreferredMode() === 'block' ? 'Block list' : 'Strict') : 'Set up') : undefined}
          onPress={() => router.push('/focus-settings')}
        />
        <Divider />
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
