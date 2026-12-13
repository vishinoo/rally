import { useQueryClient } from '@tanstack/react-query';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { winRate } from '@/core/stakes';
import { formatDuration } from '@/core/timer';
import { useUserId } from '@/lib/auth';
import { qk, useFriendships, useProfileByUsername } from '@/lib/queries';
import { rpc } from '@/lib/supabase';
import { nameOf } from '@/lib/types';
import { Avatar, Button, EmptyState, ErrorNote, Loading, Pill, Row, Screen, Stat, T } from '@/ui/kit';
import { colors } from '@/ui/theme';

export default function ProfileScreen() {
  const { username } = useLocalSearchParams<{ username: string }>();
  const uid = useUserId();
  const qc = useQueryClient();
  const profile = useProfileByUsername(username ?? '');
  const friendships = useFriendships();
  const [busy, setBusy] = useState(false);

  if (profile.isLoading) return <Screen><Loading /></Screen>;
  if (profile.error) return <Screen><ErrorNote message="Couldn't load this profile." onRetry={() => profile.refetch()} /></Screen>;
  const p = profile.data;
  if (!p) {
    return (
      <Screen>
        <Button title="Back" kind="ghost" onPress={() => router.back()} style={{ alignSelf: 'flex-start', minHeight: 40 }} />
        <EmptyState title="No one by that name." body={`There's no Rally account called @${username}.`} />
      </Screen>
    );
  }
  if (p.id === uid) return <Redirect href="/me" />;

  const f = friendships.data;
  const isFriend = !!f?.friends.some((x) => x.id === p.id);
  const incoming = f?.incoming.find((x) => x.requester_id === p.id);
  const outgoing = f?.outgoing.find((x) => x.addressee_id === p.id);
  const name = nameOf(p);

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: qk.friends });
    } catch (e) {
      Alert.alert('Something went wrong', e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  }

  function confirmRemove() {
    Alert.alert(`Remove ${name} as a friend?`, 'They won\'t be told.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => act(() => rpc('remove_friend', { p_user: p!.id })) },
    ]);
  }

  return (
    <Screen>
      <Button title="Back" kind="ghost" onPress={() => router.back()} style={{ alignSelf: 'flex-start', minHeight: 40 }} />
      <View style={{ alignItems: 'center', gap: 6 }}>
        <Avatar id={p.id} name={name} path={p.avatar_path} size={88} />
        <T v="title" style={{ textAlign: 'center' }}>{name}</T>
        <T v="caption" color={colors.muted}>@{p.username}{p.institution ? ` · ${p.institution}` : ''}</T>
        {isFriend ? <Pill label="Friends" bg={colors.sage} /> : null}
      </View>
      {p.bio ? <T style={{ textAlign: 'center' }}>{p.bio}</T> : null}

      {isFriend ? (
        <Row gap={8}>
          <Button title="Challenge" style={{ flex: 1 }} onPress={() => router.push({ pathname: '/challenge/new', params: { friend: p.id } })} />
          <Button title="Remove" kind="ghost" style={{ flex: 1 }} loading={busy} onPress={confirmRemove} />
        </Row>
      ) : incoming ? (
        <Row gap={8}>
          <Button title="Accept request" style={{ flex: 1 }} loading={busy} onPress={() => act(() => rpc('respond_friend_request', { p_friendship: incoming.id, p_accept: true }))} />
          <Button title="Decline" kind="ghost" style={{ flex: 1 }} disabled={busy} onPress={() => act(() => rpc('respond_friend_request', { p_friendship: incoming.id, p_accept: false }))} />
        </Row>
      ) : outgoing ? (
        <Button title="Request sent" kind="secondary" disabled />
      ) : (
        <Button title="Add friend" loading={busy} disabled={!f} onPress={() => act(() => rpc('send_friend_request', { p_user: p.id }))} />
      )}

      <Row gap={10}>
        <Stat value={p.total_points.toLocaleString()} label="Points" />
        <Stat value={`${p.current_streak}d`} label={`Streak · best ${p.longest_streak}d`} />
      </Row>
      <Row gap={10}>
        <Stat value={`${p.challenges_completed}–${p.challenges_failed}`} label="Challenges won–lost" />
        <Stat value={winRate(p.challenges_completed, p.challenges_failed) != null ? `${winRate(p.challenges_completed, p.challenges_failed)}%` : '—'} label="Win rate" />
      </Row>
      <Row gap={10}>
        <Stat value={formatDuration(p.total_focus_seconds)} label="Focused" />
        <Stat value={String(p.sessions_completed)} label="Sessions" />
      </Row>
      {p.interests.length ? (
        <View style={{ gap: 8 }}>
          <T v="caption" color={colors.muted}>Studies</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {p.interests.map((i) => (
              <Pill key={i} label={i} />
            ))}
          </View>
        </View>
      ) : null}
    </Screen>
  );
}
