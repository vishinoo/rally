import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, RefreshControl, View } from 'react-native';

import { timeAgo } from '@/features/activity';
import { notificationText } from '@/features/notification-text';
import { routeForNotification } from '@/lib/push';
import { qk, useNotifications } from '@/lib/queries';
import { rpc } from '@/lib/supabase';
import { nameOf } from '@/lib/types';
import { Avatar, Button, Card, Divider, EmptyState, ErrorNote, Loading, Row, Screen, T } from '@/ui/kit';
import { colors } from '@/ui/theme';

export default function Notifications() {
  const qc = useQueryClient();
  const list = useNotifications();
  const unread = (list.data ?? []).filter((n) => !n.read_at);

  // Opening the screen marks what's visible as read after a short pause, so the dots are seen first.
  useEffect(() => {
    if (!unread.length) return;
    const t = setTimeout(() => {
      rpc('mark_notifications_read', { p_ids: unread.map((n) => n.id) })
        .then(() => qc.invalidateQueries({ queryKey: qk.notifications }))
        .catch(() => {});
    }, 2500);
    return () => clearTimeout(t);
  }, [unread.map((n) => n.id).join(','), qc]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Screen refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => { list.refetch(); }} />}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Button title="Back" kind="ghost" onPress={() => router.back()} style={{ minHeight: 40 }} />
        {unread.length ? (
          <Button
            title="Mark all read"
            kind="ghost"
            style={{ minHeight: 40 }}
            onPress={() => rpc('mark_notifications_read', {}).then(() => qc.invalidateQueries({ queryKey: qk.notifications }))}
          />
        ) : null}
      </Row>
      <T v="title">Notifications</T>
      {list.isLoading ? (
        <Loading />
      ) : list.error ? (
        <ErrorNote message="Couldn't load notifications." onRetry={() => list.refetch()} />
      ) : (list.data ?? []).length === 0 ? (
        <EmptyState title="All quiet." body="Invites, friend requests and challenge votes will show up here." />
      ) : (
        <Card style={{ paddingVertical: 4 }}>
          {list.data!.map((n, i) => {
            const href = routeForNotification(n.type, (n.payload ?? {}) as Record<string, unknown>);
            const body = (
              <Row style={{ paddingVertical: 12, alignItems: 'flex-start' }}>
                {n.actor ? <Avatar id={n.actor.id} name={nameOf(n.actor)} path={n.actor.avatar_path} size={36} /> : <View style={{ width: 36 }} />}
                <View style={{ flex: 1, gap: 2 }}>
                  <T v={n.read_at ? 'body' : 'label'}>{notificationText(n, n.actor)}</T>
                  <T v="caption" color={colors.muted}>{timeAgo(n.created_at)}</T>
                </View>
                {!n.read_at ? <View accessibilityLabel="Unread" style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brass, marginTop: 7 }} /> : null}
              </Row>
            );
            return (
              <View key={n.id}>
                {i ? <Divider /> : null}
                {href ? (
                  <Pressable accessibilityRole="button" onPress={() => router.push(href as any)}>{body}</Pressable>
                ) : (
                  body
                )}
              </View>
            );
          })}
        </Card>
      )}
    </Screen>
  );
}
