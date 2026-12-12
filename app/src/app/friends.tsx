import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, RefreshControl, Share, View } from 'react-native';

import { useAuth } from '@/lib/auth';
import { friendUrl } from '@/lib/links';
import { qk, useFriendships, useUserSearch } from '@/lib/queries';
import { rpc } from '@/lib/supabase';
import { nameOf, type MiniProfile } from '@/lib/types';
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

export default function Friends() {
  const qc = useQueryClient();
  const { profile } = useAuth();
  const friendships = useFriendships();
  const [term, setTerm] = useState('');
  const search = useUserSearch(term);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function act(key: string, fn: () => Promise<unknown>) {
    setBusyId(key);
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: qk.friends });
    } catch (e) {
      Alert.alert('Something went wrong', e instanceof Error ? e.message : undefined);
    } finally {
      setBusyId(null);
    }
  }

  const f = friendships.data;
  const relation = (id: string) =>
    f?.friends.some((x) => x.id === id) ? 'friend' : f?.outgoing.some((x) => x.addressee_id === id) ? 'sent' : f?.incoming.some((x) => x.requester_id === id) ? 'incoming' : 'none';

  return (
    <Screen refreshControl={<RefreshControl refreshing={friendships.isRefetching} onRefresh={() => { friendships.refetch(); }} />}>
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

          <SectionHeader title={`Friends · ${f!.friends.length}`} />
          {f!.friends.length === 0 ? (
            <EmptyState
              title="Study with people you know."
              body="Search above, or send your friend link. Anyone who opens it can add you."
              action="Share my friend link"
              onAction={() => profile && Share.share({ message: `Add me on Rally: ${friendUrl(String(profile.username))}` })}
            />
          ) : (
            <Card style={{ paddingVertical: 4 }}>
              {f!.friends.map((p, i) => (
                <View key={p.id}>
                  {i ? <Divider /> : null}
                  <Person p={p} right={<Button title="Challenge" kind="secondary" style={{ minHeight: 38, paddingHorizontal: 14 }} onPress={() => router.push({ pathname: '/challenge/new', params: { friend: p.id } })} />} />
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
