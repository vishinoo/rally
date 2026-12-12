import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, RefreshControl, View } from 'react-native';

import { LiveRoomCard } from '@/features/room-cards';
import { qk, useMyRooms, usePublicRooms } from '@/lib/queries';
import { rpc } from '@/lib/supabase';
import { Button, Card, EmptyState, ErrorNote, Field, Loading, Row, Screen, Segmented, T } from '@/ui/kit';
import { colors } from '@/ui/theme';

export default function Rooms() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'mine' | 'browse'>('mine');
  const [search, setSearch] = useState('');
  const [code, setCode] = useState('');
  const mine = useMyRooms();
  const pub = usePublicRooms(tab === 'browse' ? search : '');
  const myIds = new Set(mine.data?.map((r) => r.id));

  const favourite = async (roomId: string, on: boolean) => {
    try {
      await rpc('set_room_favourite', { p_room: roomId, p_favourite: on });
      qc.invalidateQueries({ queryKey: qk.myRooms });
    } catch (e) {
      Alert.alert('Could not update', (e as Error).message);
    }
  };

  const joinByCode = async () => {
    const c = code.trim().replace(/^.*\/i\//, '');
    if (!c) return;
    try {
      const r = await rpc<{ id: string }>('join_room_by_code', { p_code: c });
      setCode('');
      qc.invalidateQueries({ queryKey: qk.myRooms });
      router.push(`/room/${r.id}`);
    } catch (e) {
      Alert.alert('Could not join', (e as Error).message);
    }
  };

  return (
    <Screen refreshControl={<RefreshControl refreshing={mine.isRefetching} onRefresh={() => { void (tab === 'mine' ? mine.refetch() : pub.refetch()); }} />}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="title">Rooms</T>
        <Button title="New" style={{ minHeight: 44 }} onPress={() => router.push('/room/new')} />
      </Row>
      <Segmented value={tab} onChange={setTab} options={[{ value: 'mine', label: 'My rooms' }, { value: 'browse', label: 'Browse public' }]} />

      {tab === 'mine' ? (
        mine.isLoading ? (
          <Loading />
        ) : mine.error ? (
          <ErrorNote message="Couldn't load your rooms." onRetry={() => mine.refetch()} />
        ) : mine.data?.length ? (
          <>
            {mine.data.map((r) =>
              r.live ? (
                <LiveRoomCard key={r.id} room={r} onPress={() => router.push(`/room/${r.id}`)} />
              ) : (
                <Card key={r.id} onPress={() => router.push(`/room/${r.id}`)} accessibilityLabel={`Open ${r.name}`}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <View style={{ flex: 1 }}>
                      <T style={{ fontFamily: 'InstrumentSerif_400Regular', fontSize: 24 }}>{r.name}</T>
                      <T v="caption" color={colors.muted}>
                        {r.visibility === 'public' ? 'Public' : 'Private'} · {r.members.length} {r.members.length === 1 ? 'member' : 'members'}
                        {r.role === 'owner' ? ' · You own this' : ''}
                      </T>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={r.is_favourite ? 'Remove from favourites' : 'Add to favourites'}
                      hitSlop={10}
                      onPress={() => favourite(r.id, !r.is_favourite)}
                      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                      <T style={{ fontSize: 22 }} color={r.is_favourite ? colors.brass : colors.faint}>{r.is_favourite ? '★' : '☆'}</T>
                    </Pressable>
                  </Row>
                </Card>
              ),
            )}
          </>
        ) : (
          <EmptyState title="No rooms yet." body="Create a private room for your friends, or browse public rooms to find study partners." action="Create a room" onAction={() => router.push('/room/new')} />
        )
      ) : (
        <>
          <Field label="Search public rooms" value={search} onChangeText={setSearch} placeholder="e.g. Organic chemistry" autoCorrect={false} />
          {pub.isLoading ? (
            <Loading />
          ) : pub.data?.length ? (
            pub.data.map((r) => (
              <Card key={r.id} onPress={() => router.push(`/room/${r.id}`)} accessibilityLabel={`Open ${r.name}`}>
                <T style={{ fontFamily: 'InstrumentSerif_400Regular', fontSize: 24 }}>{r.name}</T>
                {r.description ? <T color={colors.ink2} numberOfLines={2}>{r.description}</T> : null}
                <T v="caption" color={colors.muted} style={{ marginTop: 4 }}>
                  {r.room_members?.[0]?.count ?? 0} members{myIds.has(r.id) ? ' · You’re a member' : ''}
                </T>
              </Card>
            ))
          ) : (
            <EmptyState title="Nothing here yet." body={search ? 'No public rooms match that.' : 'No public rooms yet. Make one and others can find it.'} />
          )}
        </>
      )}

      <Card tone="sunk" style={{ gap: 10 }}>
        <T v="label">Have an invite?</T>
        <Field label="Invite link or code" value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} />
        <Button title="Join" kind="secondary" disabled={!code.trim()} onPress={joinByCode} />
      </Card>
    </Screen>
  );
}
