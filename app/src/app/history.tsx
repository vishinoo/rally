import { useInfiniteQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Pressable, RefreshControl, View } from 'react-native';

import { formatDuration } from '@/core/timer';
import { useUserId } from '@/lib/auth';
import { rpc } from '@/lib/supabase';
import { Button, Card, Divider, EmptyState, ErrorNote, Loading, Row, Screen, T } from '@/ui/kit';
import { colors } from '@/ui/theme';

interface HistoryRow {
  session_id: string;
  room_id: string | null;
  room_name: string | null;
  starts_at: string;
  duration_seconds: number;
  focused_seconds: number;
  objective: string | null;
  goal_status: string | null;
  completed_goal: boolean | null;
  phone_away_kept: boolean | null;
  lock_broken: boolean;
}

const PAGE = 50;

function dayLabel(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
}

function goalText(r: HistoryRow): string | null {
  if (!r.objective) return null;
  switch (r.goal_status) {
    case 'confirmed': return 'Goal confirmed';
    case 'pending': return 'Waiting for the room to confirm';
    case 'disputed': return 'Goal not confirmed';
    case 'unverified': return 'Goal done (unconfirmed)';
    default: return r.completed_goal ? 'Goal done' : 'Goal not finished';
  }
}

/** Every finished session, newest first, grouped by day. */
export default function History() {
  const uid = useUserId();
  const q = useInfiniteQuery({
    queryKey: ['history', uid],
    enabled: !!uid,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => rpc<HistoryRow[]>('my_session_history', { p_before: pageParam, p_limit: PAGE }),
    getNextPageParam: (last) => (last.length === PAGE ? last[last.length - 1].starts_at : undefined),
  });
  const rows = q.data?.pages.flat() ?? [];
  const days: { day: string; rows: HistoryRow[]; seconds: number }[] = [];
  for (const r of rows) {
    const day = dayLabel(r.starts_at);
    const last = days[days.length - 1];
    if (last?.day === day) {
      last.rows.push(r);
      last.seconds += r.focused_seconds;
    } else days.push({ day, rows: [r], seconds: r.focused_seconds });
  }

  return (
    <Screen refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} />}>
      <Row>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} hitSlop={10} style={{ minHeight: 44, justifyContent: 'center' }}>
          <T v="label" color={colors.forest}>‹ Back</T>
        </Pressable>
      </Row>
      <T v="title">Session history</T>
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorNote message="Couldn't load your sessions." onRetry={() => q.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState title="No sessions yet." body="Finish a focus session and it shows up here." action="Start one" onAction={() => router.push('/solo')} />
      ) : (
        days.map((d) => (
          <View key={d.day} style={{ gap: 8 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T v="label">{d.day}</T>
              <T v="caption" color={colors.muted}>{formatDuration(d.seconds)}</T>
            </Row>
            <Card style={{ paddingVertical: 4 }}>
              {d.rows.map((r, i) => (
                <View key={r.session_id}>
                  {i ? <Divider /> : null}
                  <View style={{ paddingVertical: 10, gap: 2 }}>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <T v="label" style={{ flex: 1 }}>{r.room_name ?? 'Solo'}</T>
                      <T v="caption" color={colors.muted}>
                        {new Date(r.starts_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} · {formatDuration(r.focused_seconds)}
                      </T>
                    </Row>
                    {r.objective ? <T v="caption" color={colors.ink2}>“{r.objective}”</T> : null}
                    <T v="caption" color={colors.muted}>
                      {[goalText(r), r.lock_broken ? 'Unlocked early' : r.phone_away_kept ? 'Phone stayed away' : null].filter(Boolean).join(' · ') || ' '}
                    </T>
                  </View>
                </View>
              ))}
            </Card>
          </View>
        ))
      )}
      {q.hasNextPage ? <Button title="Show older" kind="ghost" loading={q.isFetchingNextPage} onPress={() => q.fetchNextPage()} /> : null}
    </Screen>
  );
}
