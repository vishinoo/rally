import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { ROOM_THEMES } from '@/core/schemas';
import { useUserId } from '@/lib/auth';
import { qk, useRoom, useRoomMembers } from '@/lib/queries';
import { friendlyError, rpc, supabase } from '@/lib/supabase';
import { nameOf } from '@/lib/types';
import { Avatar, Button, Card, Chip, Divider, Field, Loading, Row, Screen, Segmented, T } from '@/ui/kit';
import { colors } from '@/ui/theme';

export default function RoomSettings() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const uid = useUserId();
  const qc = useQueryClient();
  const room = useRoom(id);
  const members = useRoomMembers(id);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [rules, setRules] = useState('');
  const [theme, setTheme] = useState<(typeof ROOM_THEMES)[number]>('library');
  const [visibility, setVisibility] = useState<'private' | 'public'>('private');
  const [saving, setSaving] = useState(false);

  // Fill the form once the room loads (and again if it changes on the server).
  const [loaded, setLoaded] = useState<typeof room.data>(undefined);
  if (room.data && room.data !== loaded) {
    setLoaded(room.data);
    setName(room.data.name);
    setDescription(room.data.description);
    setRules(room.data.rules);
    setTheme(room.data.theme as (typeof ROOM_THEMES)[number]);
    setVisibility(room.data.visibility);
  }

  if (!room.data || !members.data) return <Loading />;
  const myRole = members.data.find((m) => m.user_id === uid)?.role;
  const isOwner = myRole === 'owner';

  const save = async () => {
    setSaving(true);
    const { error } = await supabase.from('rooms').update({ name: name.trim(), description, rules, theme, visibility }).eq('id', id);
    setSaving(false);
    if (error) return Alert.alert('Could not save', friendlyError(error));
    qc.invalidateQueries({ queryKey: qk.room(id) });
    qc.invalidateQueries({ queryKey: qk.myRooms });
    router.dismiss();
  };

  const moderate = (userId: string, who: string, action: 'remove' | 'ban' | 'unban' | 'promote' | 'demote') =>
    Alert.alert(`${action[0].toUpperCase() + action.slice(1)} ${who}?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Confirm',
        style: action === 'ban' || action === 'remove' ? 'destructive' : 'default',
        onPress: async () => {
          try {
            await rpc('moderate_member', { p_room: id, p_user: userId, p_action: action });
            qc.invalidateQueries({ queryKey: qk.roomMembers(id) });
          } catch (e) {
            Alert.alert('Not allowed', (e as Error).message);
          }
        },
      },
    ]);

  return (
    <Screen edges={['top', 'bottom']}>
      <T v="title" style={{ marginTop: 8 }}>Room settings</T>
      {isOwner ? (
        <>
          <Field label="Name" value={name} onChangeText={setName} maxLength={60} />
          <Field label="Description" value={description} onChangeText={setDescription} maxLength={280} multiline />
          <Field label="Rules" value={rules} onChangeText={setRules} maxLength={1000} multiline />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {ROOM_THEMES.map((t) => (
              <Chip key={t} label={t[0].toUpperCase() + t.slice(1)} selected={theme === t} onPress={() => setTheme(t)} />
            ))}
          </View>
          <Segmented value={visibility} onChange={setVisibility} options={[{ value: 'private', label: 'Private' }, { value: 'public', label: 'Public' }]} />
          <Button title="Save" loading={saving} disabled={!name.trim()} onPress={save} />
        </>
      ) : null}

      <T v="heading" style={{ marginTop: 8 }}>Members</T>
      <Card style={{ paddingVertical: 4 }}>
        {members.data.map((m, i) => (
          <View key={m.user_id}>
            {i ? <Divider /> : null}
            <Row style={{ paddingVertical: 10 }}>
              <Avatar id={m.user_id} name={nameOf(m.profile)} path={m.profile.avatar_path} size={36} />
              <View style={{ flex: 1 }}>
                <T v="label">{nameOf(m.profile)}{m.user_id === uid ? ' (you)' : ''}</T>
                <T v="caption" color={m.banned_at ? colors.danger : colors.muted}>{m.banned_at ? 'Banned' : m.role}</T>
              </View>
              {m.role !== 'owner' && m.user_id !== uid && (isOwner || m.role === 'member') ? (
                <Row gap={6}>
                  {isOwner && !m.banned_at ? (
                    <Chip label={m.role === 'moderator' ? 'Demote' : 'Make mod'} onPress={() => moderate(m.user_id, nameOf(m.profile), m.role === 'moderator' ? 'demote' : 'promote')} />
                  ) : null}
                  <Chip label={m.banned_at ? 'Unban' : 'Ban'} onPress={() => moderate(m.user_id, nameOf(m.profile), m.banned_at ? 'unban' : 'ban')} />
                </Row>
              ) : null}
            </Row>
          </View>
        ))}
      </Card>

      {isOwner ? (
        <Button
          title="Archive room"
          kind="danger"
          onPress={() =>
            Alert.alert('Archive this room?', 'It disappears for everyone and any running session is cancelled.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Archive',
                style: 'destructive',
                onPress: async () => {
                  try {
                    await rpc('archive_room', { p_room: id });
                    qc.invalidateQueries({ queryKey: qk.myRooms });
                    router.dismissAll();
                    router.replace('/rooms');
                  } catch (e) {
                    Alert.alert('Could not archive', (e as Error).message);
                  }
                },
              },
            ])
          }
        />
      ) : (
        <Button
          title="Leave room"
          kind="danger"
          onPress={async () => {
            try {
              await rpc('leave_room', { p_room: id });
              qc.invalidateQueries({ queryKey: qk.myRooms });
              router.dismissAll();
              router.replace('/rooms');
            } catch (e) {
              Alert.alert('Could not leave', (e as Error).message);
            }
          }}
        />
      )}
    </Screen>
  );
}
