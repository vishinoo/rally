import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';

import { formatDuration } from '@/core/timer';
import { activityText } from '@/features/activity';
import { LiveRoomCard } from '@/features/room-cards';
import { useAuth, useUserId } from '@/lib/auth';
import { useChallenges, useFriendsStudying, useMyRooms, useNotifications, usePendingClaims, useRecentActivity, useWeeklyProgress } from '@/lib/queries';
import { weekProgress } from '@/core/goals';
import { nameOf } from '@/lib/types';
import { useNow } from '@/lib/use-now';
import { Avatar, Button, Card, EmptyState, ProgressBar, Row, Screen, SectionHeader, Stat, T } from '@/ui/kit';
import { colors } from '@/ui/theme';

function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export default function Home() {
  const uid = useUserId();
  const now = useNow(60_000);
  const { profile, refreshProfile } = useAuth();
  const rooms = useMyRooms();
  const week = useWeeklyProgress();
  const claims = usePendingClaims();
  const friendsStudying = useFriendsStudying();
  const challenges = useChallenges();
  const activity = useRecentActivity();
  const notifications = useNotifications();
  const [refreshing, setRefreshing] = useState(false);

  const unread = notifications.data?.filter((n) => !n.read_at).length ?? 0;
  const live = rooms.data?.filter((r) => r.live) ?? [];
  const idle = rooms.data?.filter((r) => !r.live).slice(0, 4) ?? [];
  const myChallenges = (challenges.data ?? []).filter(
    (c) => c.status === 'open' && c.participants.some((p) => p.user_id === uid && (p.status === 'accepted' || p.status === 'invited')),
  );

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([refreshProfile(), rooms.refetch(), week.refetch(), claims.refetch(), challenges.refetch(), activity.refetch(), friendsStudying.refetch()]);
    setRefreshing(false);
  };

  return (
    <Screen refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <T v="caption" color={colors.muted}>
            {new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}
          </T>
          <T v="title" style={{ marginTop: 4 }}>
            {greeting()},{'\n'}
            {profile?.display_name?.split(' ')[0] || profile?.username}.
          </T>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={unread ? `Notifications, ${unread} unread` : 'Notifications'}
          onPress={() => router.push('/notifications')}
          style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' }}>
          <SymbolView name="bell" size={20} tintColor={colors.ink} />
          {unread ? (
            <View style={{ position: 'absolute', top: 6, right: 6, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: colors.brass, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 }}>
              <T v="caption" color="#fff" style={{ fontSize: 10, lineHeight: 12 }}>{unread > 9 ? '9+' : unread}</T>
            </View>
          ) : null}
        </Pressable>
      </Row>

      <Row gap={8}>
        <Stat value={`${profile?.current_streak ?? 0}`} label={profile?.current_streak === 1 ? 'day streak' : 'day streak'} />
        <Stat value={formatDuration((week.data?.minutes ?? 0) * 60)} label="this week" />
        <Stat value={(profile?.total_points ?? 0).toLocaleString()} label="points" />
      </Row>

      {profile?.weekly_goal_minutes ? (
        <Card onPress={() => router.push('/focus-settings')} accessibilityLabel="Weekly target" style={{ gap: 8 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="label">Weekly target</T>
            <T v="caption" color={colors.muted}>{weekProgress(week.data?.minutes ?? 0, profile.weekly_goal_minutes).label}</T>
          </Row>
          <ProgressBar value={weekProgress(week.data?.minutes ?? 0, profile.weekly_goal_minutes).fraction} />
        </Card>
      ) : null}

      {claims.data?.length ? (
        <Card tone="sunk" onPress={() => claims.data![0].room_id && router.push(`/room/${claims.data![0].room_id}`)} accessibilityLabel="Goals waiting for your confirmation" style={{ gap: 4 }}>
          <T v="label">{claims.data.length === 1 ? '1 goal to confirm' : `${claims.data.length} goals to confirm`}</T>
          <T v="caption" color={colors.muted} numberOfLines={2}>
            {claims.data
              .slice(0, 3)
              .map((c) => `${c.display_name?.trim() || c.username}: “${c.objective || 'their goal'}”`)
              .join(' · ')}
          </T>
        </Card>
      ) : null}

      {live.map((r) => (
        <LiveRoomCard key={r.id} room={r} onPress={() => router.push(`/room/${r.id}`)} />
      ))}

      <Row gap={10}>
        <Card tone="forest" style={{ flex: 1 }} onPress={() => router.push('/solo')} accessibilityLabel="Start a solo focus session">
          <T v="label" color={colors.paper} style={{ fontSize: 15 }}>Quick focus</T>
          <T v="caption" color={colors.forestText} style={{ marginTop: 4 }}>25 · 50 · 90 min</T>
        </Card>
        <Card style={{ flex: 1 }} onPress={() => router.push('/room/new')} accessibilityLabel="Create a new room">
          <T v="label" style={{ fontSize: 15 }}>New room</T>
          <T v="caption" color={colors.muted} style={{ marginTop: 4 }}>Invite with a link</T>
        </Card>
      </Row>

      {rooms.data && rooms.data.length === 0 ? (
        <EmptyState title="No rooms yet." body="Rooms are where you study with friends. Make one and share the link." action="Create a room" onAction={() => router.push('/room/new')} />
      ) : null}

      {idle.length ? (
        <>
          <SectionHeader title="Your rooms" action="All" onAction={() => router.push('/rooms')} />
          {idle.map((r) => (
            <Card key={r.id} onPress={() => router.push(`/room/${r.id}`)} accessibilityLabel={`Open ${r.name}`}>
              <Row style={{ justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}>
                  <T style={{ fontFamily: 'InstrumentSerif_400Regular', fontSize: 22 }}>{r.name}</T>
                  <T v="caption" color={colors.muted}>{r.visibility === 'public' ? 'Public' : 'Private'} · {r.members.length} {r.members.length === 1 ? 'member' : 'members'}</T>
                </View>
                <T v="label" color={colors.forest}>Open</T>
              </Row>
            </Card>
          ))}
        </>
      ) : null}

      <SectionHeader title="Friends studying now" action="Friends" onAction={() => router.push('/friends')} />
      {friendsStudying.data && friendsStudying.data.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14 }}>
          {friendsStudying.data.map((f) => (
            <Pressable
              key={f.user_id}
              accessibilityRole="button"
              accessibilityLabel={`${nameOf(f.profile)} is in ${f.session.rooms?.name ?? 'a solo session'}`}
              onPress={() => (f.session.room_id ? router.push(`/room/${f.session.room_id}`) : router.push(`/profile/${f.profile.username}`))}
              style={{ width: 68, alignItems: 'center', gap: 6 }}>
              <Avatar id={f.profile.id} name={nameOf(f.profile)} path={f.profile.avatar_path} size={56} ring ringColor={f.session.status === 'break' ? colors.onBreak : colors.forest} />
              <T v="caption" numberOfLines={1}>{nameOf(f.profile).split(' ')[0]}</T>
            </Pressable>
          ))}
        </ScrollView>
      ) : (
        <Card tone="sunk">
          <T color={colors.ink2}>Nobody’s studying right now. Start a session and your friends will see it.</T>
          <Button title="Find friends" kind="secondary" style={{ marginTop: 12 }} onPress={() => router.push('/friends')} />
        </Card>
      )}

      <SectionHeader title="Your challenges" action="All" onAction={() => router.push('/challenges')} />
      {myChallenges.length ? (
        myChallenges.slice(0, 3).map((c) => {
          const me = c.participants.find((p) => p.user_id === uid);
          const daysLeft = Math.max(0, Math.ceil((Date.parse(c.deadline) - now) / 86_400_000));
          return (
            <Card key={c.id} onPress={() => router.push(`/challenge/${c.id}`)} accessibilityLabel={`Challenge: ${c.title}`}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T v="label" style={{ flex: 1 }}>{c.title}</T>
                <T v="caption" color={colors.forest}>{c.reward_points} pts</T>
              </Row>
              <T v="caption" color={colors.muted} style={{ marginTop: 6 }}>
                {me?.status === 'invited' ? 'Invitation · tap to respond' : `${c.participants.filter((p) => p.status !== 'declined').length} in · ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left`}
              </T>
            </Card>
          );
        })
      ) : (
        <Card tone="sunk" onPress={() => router.push('/challenge/new')} accessibilityLabel="Create a challenge">
          <T color={colors.ink2}>No active challenges. Challenge a friend to 5 sessions this week?</T>
        </Card>
      )}

      {activity.data && activity.data.length ? (
        <>
          <SectionHeader title="Recent activity" />
          <Card style={{ gap: 12 }}>
            {activity.data.slice(0, 6).map((a) => (
              <T key={a.id} color={colors.ink2}>
                <T v="label">{a.actor_id === uid ? 'You' : nameOf(a.actor)}</T> {activityText(a)}
              </T>
            ))}
          </Card>
        </>
      ) : null}

    </Screen>
  );
}
