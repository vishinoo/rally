import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';

import { POINTS_EXPLAINER } from '@/core/points';
import { formatDuration } from '@/core/timer';
import { useUserId } from '@/lib/auth';
import { useLeaderboard, useMyRooms } from '@/lib/queries';
import type { LeaderboardRow } from '@/lib/types';
import { Avatar, Card, Chip, Divider, EmptyState, ErrorNote, Loading, Row, Screen, Segmented, T } from '@/ui/kit';
import { colors } from '@/ui/theme';

type Period = 'week' | 'month' | 'all';
type Metric = 'points' | 'sessions' | 'focus' | 'challenges' | 'streak';

const METRICS: { value: Metric; label: string }[] = [
  { value: 'points', label: 'Points' },
  { value: 'sessions', label: 'Sessions' },
  { value: 'focus', label: 'Focus time' },
  { value: 'challenges', label: 'Challenges' },
  { value: 'streak', label: 'Streak' },
];

function metricValue(r: LeaderboardRow, m: Metric): number {
  return m === 'points' ? r.points : m === 'sessions' ? r.sessions : m === 'focus' ? r.focus_seconds : m === 'challenges' ? r.challenges : r.streak;
}
function metricText(r: LeaderboardRow, m: Metric): string {
  return m === 'focus' ? formatDuration(r.focus_seconds) : m === 'streak' ? `${r.streak}d` : metricValue(r, m).toLocaleString();
}

export default function Ranks() {
  const uid = useUserId();
  const rooms = useMyRooms();
  const [chosenScope, setScope] = useState<string>('friends');
  const [period, setPeriod] = useState<Period>('week');
  const [metric, setMetric] = useState<Metric>('points');
  const [explain, setExplain] = useState(false);
  // Fall back to friends if the chosen room was left or archived.
  const scope = chosenScope !== 'friends' && rooms.data && !rooms.data.some((r) => r.id === chosenScope) ? 'friends' : chosenScope;
  const roomId = scope === 'friends' ? null : scope;
  const board = useLeaderboard(roomId ? 'room' : 'friends', period, roomId);


  // Points use the server's rank (points → sessions → focus). Other metrics re-sort the same rows.
  const rows = [...(board.data ?? [])]
    .map((r) => ({ ...r, points: Number(r.points), sessions: Number(r.sessions), focus_seconds: Number(r.focus_seconds), challenges: Number(r.challenges) }))
    .sort((a, b) => (metric === 'points' ? a.rank - b.rank : metricValue(b, metric) - metricValue(a, metric) || a.rank - b.rank));
  const ranked = rows.map((r, i) => ({ ...r, place: metric === 'points' ? Number(r.rank) : i > 0 && metricValue(rows[i - 1], metric) === metricValue(r, metric) ? -1 : i + 1 }));
  let lastPlace = 1;
  ranked.forEach((r) => {
    if (r.place === -1) r.place = lastPlace;
    lastPlace = r.place;
  });
  const podium = ranked.slice(0, 3);

  return (
    <Screen refreshControl={<RefreshControl refreshing={board.isRefetching} onRefresh={() => { board.refetch(); }} />}>
      <T v="title">Leaderboard</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        <Chip label="Friends" selected={scope === 'friends'} onPress={() => setScope('friends')} />
        {(rooms.data ?? []).map((r) => (
          <Chip key={r.id} label={r.name} selected={scope === r.id} onPress={() => setScope(r.id)} />
        ))}
      </ScrollView>
      <Segmented value={period} onChange={setPeriod} options={[{ value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }, { value: 'all', label: 'All time' }]} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {METRICS.map((m) => (
          <Chip key={m.value} label={m.label} selected={metric === m.value} onPress={() => setMetric(m.value)} />
        ))}
      </ScrollView>

      {board.isLoading ? (
        <Loading />
      ) : board.error ? (
        <ErrorNote message="Couldn't load the leaderboard." onRetry={() => board.refetch()} />
      ) : ranked.length <= 1 && scope === 'friends' ? (
        <EmptyState title="Just you so far." body="Add friends to see how you compare." action="Find friends" onAction={() => router.push('/friends')} />
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingTop: 8 }}>
            {[podium[1], podium[0], podium[2]].map((p, i) =>
              p ? (
                <Pressable key={p.user_id} accessibilityRole="button" accessibilityLabel={`${p.display_name || p.username}, place ${p.place}`} onPress={() => router.push(`/profile/${p.username}`)} style={{ flex: 1, alignItems: 'center' }}>
                  <Avatar id={p.user_id} name={p.display_name || p.username} path={p.avatar_path} size={i === 1 ? 66 : 54} ring={i === 1} ringColor={colors.brass} />
                  <T v="label" style={{ fontSize: 13, marginTop: 6 }} numberOfLines={1}>{p.user_id === uid ? 'You' : (p.display_name || p.username).split(' ')[0]}</T>
                  <View style={{ alignSelf: 'stretch', marginTop: 8, height: i === 1 ? 96 : i === 0 ? 70 : 54, borderTopLeftRadius: 14, borderTopRightRadius: 14, backgroundColor: i === 1 ? colors.charcoal : colors.paper3, alignItems: 'center', justifyContent: 'center' }}>
                    <T v="number" color={i === 1 ? colors.cream : colors.ink} style={{ fontSize: i === 1 ? 32 : 26 }}>{p.place}</T>
                    <T v="caption" color={i === 1 ? colors.nightSoft : colors.ink2}>{metricText(p, metric)}</T>
                  </View>
                </Pressable>
              ) : (
                <View key={i} style={{ flex: 1 }} />
              ),
            )}
          </View>
          {ranked.length > 3 ? (
            <Card style={{ paddingVertical: 4 }}>
              {ranked.slice(3).map((r, i) => (
                <View key={r.user_id}>
                  {i ? <Divider /> : null}
                  <Pressable accessibilityRole="button" onPress={() => router.push(`/profile/${r.username}`)}>
                    <Row style={{ paddingVertical: 11 }}>
                      <T v="caption" color={colors.muted} style={{ width: 22 }}>{r.place}</T>
                      <Avatar id={r.user_id} name={r.display_name || r.username} path={r.avatar_path} size={36} />
                      <View style={{ flex: 1 }}>
                        <T v="label">{r.user_id === uid ? 'You' : r.display_name || r.username}</T>
                        <T v="caption" color={colors.muted}>{r.sessions} sessions · {r.challenges} challenges</T>
                      </View>
                      <T v="label" style={{ fontFamily: 'Inter_600SemiBold' }}>{metricText(r, metric)}</T>
                    </Row>
                  </Pressable>
                </View>
              ))}
            </Card>
          ) : null}
        </>
      )}

      <Card tone="sunk" onPress={() => setExplain((x) => !x)} accessibilityLabel="How points are counted">
        <T v="label">How ranking works {explain ? '▾' : '▸'}</T>
        {explain ? (
          <View style={{ gap: 6, marginTop: 10 }}>
            <T v="caption" color={colors.ink2}>Ranked by points earned in the period, then finished sessions, then focus time.</T>
            {POINTS_EXPLAINER.map((l) => (
              <T key={l} v="caption" color={colors.ink2}>· {l}</T>
            ))}
          </View>
        ) : null}
      </Card>
    </Screen>
  );
}
