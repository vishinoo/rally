import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, RefreshControl, Share, View } from 'react-native';

import { formatClock, formatDuration } from '@/core/timer';
import { useAuth } from '@/lib/auth';
import { friendUrl } from '@/lib/links';
import { qk, useFriendsOverview, useFriendships, useMyRooms, useUserSearch, type FriendOverview } from '@/lib/queries';
import { rpc } from '@/lib/supabase';
import { nameOf, type MiniProfile } from '@/lib/types';
import { useNow } from '@/lib/use-now';
import { Avatar, Button, Card, Divider, EmptyState, ErrorNote, Field, Loading, Row, Screen, SectionHeader, T } from '@/ui/kit';
import { colors } from '@/ui/theme';

function Person({ p, right, sub }: { p: MiniProfile; right?: React.ReactNode; sub?: string }) {
  return (
    <Row style={{ paddingVertical: 10 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Open ${nameOf(p)}'s profile`} onPress={() => router.push(`/profile/${p.username}`)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Avatar id={p.id} name={nameOf(p)} path={p.avatar_path} size={40} />
        <View style={{ flex: 1 }}>
          <T v="label" numberOfLines={1}>{nameOf(p)}</T>
          <T v="caption" color={colors.muted} numberOfLines={1}>@{p.username}{sub ? ` · ${sub}` : ''}</T>
        </View>
      </Pressable>
      {right}
    </Row>
  );
}

function friendLine(f: FriendOverview, now: number): string {
  if (f.studying) {
    const left = f.session_ends_at ? formatClock(Date.parse(f.session_ends_at) - now) + ' left' : '';
    return [f.room_name ? `Studying in ${f.room_name}` : 'Studying now', left].filter(Boolean).join(' · ');
  }
  const parts = [f.week_minutes ? `${formatDuration(f.week_minutes * 60)} this week` : 'Not studied this week'];
  if (f.current_streak > 1) parts.push(`${f.current_streak}-day streak`);
  return parts.join(' · ');
}

export default function Friends() {
  const qc = useQueryClient();
  const { profile } = useAuth();
  const friendships = useFriendships();
  const overview = useFriendsOverview();
  const myRooms = useMyRooms();
  const [term, setTerm] = useState('');
  const search = useUserSearch(term);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function act(key: string, fn: () => Promise<unknown>) {
    setBusyId(key);
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: qk.friends });
      await qc.invalidateQueries({ queryKey: qk.friendsOverview });
    } catch (e) {
      Alert.alert('Something went wrong', e instanceof Error ? e.message : undefined);
    } finally {
      setBusyId(null);
    }
  }

  const f = friendships.data;
  const now = useNow(30_000);
  const rows: FriendOverview[] =
    overview.data ??
    (f?.friends ?? []).map((p) => ({
      user_id: p.id, username: String(p.username), display_name: p.display_name, avatar_path: p.avatar_path,
      current_streak: 0, week_minutes: 0, studying: false, session_ends_at: null, room_id: null, room_name: null,
    }));

  const inviteToRoom = (friend: FriendOverview) => {
    const rooms = (myRooms.data ?? []).filter((r) => !r.archived_at).slice(0, 6);
    if (!rooms.length) {
      return Alert.alert('No rooms yet', 'Create a room first, then invite friends to it.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Create a room', onPress: () => router.push('/room/new') },
      ]);
    }
    Alert.alert(`Invite ${friend.display_name || friend.username} to…`, undefined, [
      ...rooms.map((r) => ({ text: r.name, onPress: () => act(`inv${friend.user_id}`, () => rpc('invite_to_room', { p_room: r.id, p_user: friend.user_id })) })),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  };

  const more = (friend: FriendOverview) => {
    const who = friend.display_name || friend.username;
    Alert.alert(who, undefined, [
      { text: 'Invite to a room', onPress: () => inviteToRoom(friend) },
      { text: 'Challenge', onPress: () => router.push({ pathname: '/challenge/new', params: { friend: friend.user_id } }) },
      { text: 'View profile', onPress: () => router.push(`/profile/${friend.username}`) },
      {
        text: 'Remove friend',
        style: 'destructive',
        onPress: () =>
          Alert.alert(`Remove ${who}?`, 'You’ll stop seeing each other’s study status.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Remove', style: 'destructive', onPress: () => act(`rm${friend.user_id}`, () => rpc('remove_friend', { p_user: friend.user_id })) },
          ]),
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };
  const relation = (id: string) =>
    f?.friends.some((x) => x.id === id) ? 'friend' : f?.outgoing.some((x) => x.addressee_id === id) ? 'sent' : f?.incoming.some((x) => x.requester_id === id) ? 'incoming' : 'none';

  return (
    <Screen refreshControl={<RefreshControl refreshing={friendships.isRefetching} onRefresh={() => { friendships.refetch(); overview.refetch(); }} />}>
      <Button title="Back" kind="ghost" onPress={() => router.back()} style={{ alignSelf: 'flex-start', minHeight: 40 }} />
      <T v="title">Friends</T>

      <Field label="Find people" placeholder="Name or username" value={term} onChangeText={setTerm} autoCapitalize="none" autoCorrect={false} clearButtonMode="while-editing" />
      {term.trim().length >= 2 ? (
        <Card style={{ paddingVertical: 4 }}>
          {search.isLoading ? (
            <Loading />
          ) : (search.data ?? []).length === 0 ? (
            <T color={colors.muted} style={{ paddingVertical: 12 }}>No one matches “{term.trim()}”.</T>
          ) : (
            search.data!.map((p, i) => {
              const r = relation(p.id);
              return (
                <View key={p.id}>
                  {i ? <Divider /> : null}
                  <Person
                    p={p}
                    sub={p.institution ?? undefined}
                    right={
                      r === 'friend' ? (
                        <T v="caption" color={colors.forest}>Friends</T>
                      ) : r === 'sent' ? (
                        <T v="caption" color={colors.muted}>Requested</T>
                      ) : (
                        <Button
                          title={r === 'incoming' ? 'Accept' : 'Add'}
                          style={{ minHeight: 38, paddingHorizontal: 16 }}
                          loading={busyId === p.id}
                          onPress={() => act(p.id, () => rpc('send_friend_request', { p_user: p.id }))}
                        />
                      )
                    }
                  />
                </View>
              );
            })
          )}
        </Card>
      ) : null}

      {friendships.isLoading ? (
        <Loading />
      ) : friendships.error ? (
        <ErrorNote message="Couldn't load your friends." onRetry={() => friendships.refetch()} />
      ) : (
        <>
          {f!.incoming.length ? (
            <>
              <SectionHeader title={`Requests · ${f!.incoming.length}`} />
              <Card style={{ paddingVertical: 4 }}>
                {f!.incoming.map((r, i) => (
                  <View key={r.id}>
                    {i ? <Divider /> : null}
                    <Person
                      p={r.requester}
                      right={
                        <Row gap={6}>
                          <Button title="Accept" style={{ minHeight: 38, paddingHorizontal: 14 }} loading={busyId === r.id} onPress={() => act(r.id, () => rpc('respond_friend_request', { p_friendship: r.id, p_accept: true }))} />
                          <Button title="Decline" kind="ghost" style={{ minHeight: 38, paddingHorizontal: 12 }} disabled={busyId === r.id} onPress={() => act(r.id, () => rpc('respond_friend_request', { p_friendship: r.id, p_accept: false }))} />
                        </Row>
                      }
                    />
                  </View>
                ))}
              </Card>
            </>
          ) : null}

          <SectionHeader title={`Friends · ${f!.friends.length}${rows.some((x) => x.studying) ? ` · ${rows.filter((x) => x.studying).length} studying` : ''}`} />
          {f!.friends.length === 0 ? (
            <EmptyState
              title="Study with people you know."
              body="Search above, or send your friend link. Anyone who opens it can add you."
              action="Share my friend link"
              onAction={() => profile && Share.share({ message: `Add me on Rally: ${friendUrl(String(profile.username))}` })}
            />
          ) : (
            <Card style={{ paddingVertical: 4 }}>
              {rows.map((x, i) => (
                <View key={x.user_id}>
                  {i ? <Divider /> : null}
                  <Row style={{ paddingVertical: 10 }}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${x.display_name || x.username}. ${friendLine(x, now)}`}
                      onPress={() => router.push(`/profile/${x.username}`)}
                      style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                      <Avatar id={x.user_id} name={x.display_name || x.username} path={x.avatar_path} size={40} status={x.studying ? 'studying' : undefined} />
                      <View style={{ flex: 1 }}>
                        <T v="label" numberOfLines={1}>{x.display_name || x.username}</T>
                        <T v="caption" color={x.studying ? colors.forest : colors.muted} numberOfLines={1}>{friendLine(x, now)}</T>
                      </View>
                    </Pressable>
                    {x.studying && x.room_id ? (
                      <Button title="Join" style={{ minHeight: 38, paddingHorizontal: 16 }} onPress={() => router.push(`/room/${x.room_id}`)} />
                    ) : (
                      <Button title="Challenge" kind="secondary" style={{ minHeight: 38, paddingHorizontal: 14 }} onPress={() => router.push({ pathname: '/challenge/new', params: { friend: x.user_id } })} />
                    )}
                    <Button title="···" kind="ghost" accessibilityLabel={`More for ${x.display_name || x.username}`} loading={busyId === `rm${x.user_id}` || busyId === `inv${x.user_id}`} style={{ minHeight: 38, paddingHorizontal: 8 }} onPress={() => more(x)} />
                  </Row>
                </View>
              ))}
            </Card>
          )}

          {f!.outgoing.length ? (
            <>
              <SectionHeader title="Sent requests" />
              <Card style={{ paddingVertical: 4 }}>
                {f!.outgoing.map((r, i) => (
                  <View key={r.id}>
                    {i ? <Divider /> : null}
                    <Person
                      p={r.addressee}
                      right={<Button title="Cancel" kind="ghost" style={{ minHeight: 38, paddingHorizontal: 12 }} loading={busyId === r.id} onPress={() => act(r.id, () => rpc('remove_friend', { p_user: r.addressee_id }))} />}
                    />
                  </View>
                ))}
              </Card>
            </>
          ) : null}

          {f!.friends.length > 0 && profile ? (
            <Button title="Share my friend link" kind="secondary" onPress={() => Share.share({ message: `Add me on Rally: ${friendUrl(String(profile.username))}` })} />
          ) : null}
        </>
      )}
    </Screen>
  );
}
