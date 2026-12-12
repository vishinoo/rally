import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { hoursToTargetMinutes, weekProgress, type GoalConfirmation, type LockPolicy } from '@/core/goals';
import { ROOM_THEMES } from '@/core/schemas';
import { formatDuration } from '@/core/timer';
import { useUserId } from '@/lib/auth';
import { qk, useFriendsOverview, useRoom, useRoomMembers, useWeeklyProgress } from '@/lib/queries';
import { friendlyError, rpc, supabase } from '@/lib/supabase';
import { nameOf } from '@/lib/types';
import { Avatar, Button, Card, Chip, Divider, Field, Loading, ProgressBar, Row, Screen, Segmented, T } from '@/ui/kit';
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
  const [lockPolicy, setLockPolicy] = useState<LockPolicy>('any');
  const [goalCheck, setGoalCheck] = useState<GoalConfirmation>('peer');
  const [weeklyHours, setWeeklyHours] = useState('');
  const [defaultMinutes, setDefaultMinutes] = useState(25);
  const [saving, setSaving] = useState(false);
  const [inviting, setInviting] = useState<string | null>(null);
  const week = useWeeklyProgress(id);
  const friends = useFriendsOverview();

  // Fill the form once the room loads (and again if it changes on the server).
  const [loaded, setLoaded] = useState<typeof room.data>(undefined);
  if (room.data && room.data !== loaded) {
    setLoaded(room.data);
    setName(room.data.name);
    setDescription(room.data.description);
    setRules(room.data.rules);
    setTheme(room.data.theme as (typeof ROOM_THEMES)[number]);
    setVisibility(room.data.visibility);
    setLockPolicy(room.data.lock_policy as LockPolicy);
    setGoalCheck(room.data.goal_confirmation as GoalConfirmation);
    setWeeklyHours(room.data.weekly_goal_minutes ? String(room.data.weekly_goal_minutes / 60) : '');
    setDefaultMinutes(Math.round(room.data.default_duration_seconds / 60));
  }

  if (!room.data || !members.data) return <Loading />;
  const myRole = members.data.find((m) => m.user_id === uid)?.role;
  const isOwner = myRole === 'owner';

  const save = async () => {
    setSaving(true);
    const { error } = await supabase
      .from('rooms')
      .update({
        name: name.trim(),
        description,
        rules,
        theme,
        visibility,
        lock_policy: lockPolicy,
        goal_confirmation: goalCheck,
        weekly_goal_minutes: hoursToTargetMinutes(Number(weeklyHours)),
        default_duration_seconds: defaultMinutes * 60,
      })
      .eq('id', id);
    setSaving(false);
    if (error) return Alert.alert('Could not save', friendlyError(error));
    qc.invalidateQueries({ queryKey: qk.room(id) });
    qc.invalidateQueries({ queryKey: qk.myRooms });
    qc.invalidateQueries({ queryKey: qk.weekly(id) });
    router.dismiss();
  };

  const memberIds = new Set(members.data.filter((m) => !m.banned_at).map((m) => m.user_id));
  const invitable = (friends.data ?? []).filter((f) => !memberIds.has(f.user_id));
  const invite = async (userId: string) => {
    setInviting(userId);
    try {
      await rpc('invite_to_room', { p_room: id, p_user: userId });
      Alert.alert('Invite sent', 'They’ll get a notification to join.');
    } catch (e) {
      Alert.alert('Could not invite', (e as Error).message);
    } finally {
      setInviting(null);
    }
  };
  const nameById = new Map(members.data.map((m) => [m.user_id, nameOf(m.profile)]));
  const roomWeek = weekProgress(week.data?.minutes ?? 0, week.data?.target_minutes);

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

      <T v="heading" style={{ marginTop: 4 }}>This week</T>
      <Card style={{ gap: 8 }}>
        <T v="label">{week.data?.target_minutes ? `Room goal: ${roomWeek.label}` : roomWeek.label}</T>
        {week.data?.target_minutes ? <ProgressBar value={roomWeek.fraction} /> : null}
        {(week.data?.members ?? []).slice(0, 8).map((m) => (
          <Row key={m.user_id} style={{ justifyContent: 'space-between' }}>
            <T v="caption" color={colors.ink2}>{m.user_id === uid ? 'You' : nameById.get(m.user_id) ?? 'Former member'}</T>
            <T v="caption" color={colors.muted}>{formatDuration(m.minutes * 60)}</T>
          </Row>
        ))}
        {week.data && !week.data.members?.length ? <T v="caption" color={colors.muted}>No finished sessions here this week yet.</T> : null}
      </Card>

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

          <T v="heading" style={{ marginTop: 8 }}>Focus rules</T>
          <T v="label">Phone lock</T>
          <Segmented
            value={lockPolicy}
            onChange={setLockPolicy}
            options={[
              { value: 'any', label: 'Members choose' },
              { value: 'strict', label: 'Strict' },
            ]}
          />
          <T v="caption" color={colors.muted}>
            {lockPolicy === 'strict'
              ? 'Locks in this room block everything except each person’s allowed apps. Block-list locks aren’t accepted.'
              : 'Each person blocks their own list (like Instagram and TikTok) or everything. The room sees which.'}
          </T>
          <T v="label">Session goals</T>
          <Segmented
            value={goalCheck}
            onChange={setGoalCheck}
            options={[
              { value: 'peer', label: 'Room confirms' },
              { value: 'self', label: 'Self check-in' },
            ]}
          />
          <T v="caption" color={colors.muted}>
            {goalCheck === 'peer'
              ? 'When someone says they finished, the others in that session confirm it (30 points). Unanswered after 12 hours: 15. Disputed: 0.'
              : 'People check in on their own goal (10 points). Nobody confirms.'}
          </T>
          <Field label="Weekly room goal (hours, everyone combined)" keyboardType="number-pad" value={weeklyHours} onChangeText={setWeeklyHours} placeholder="Off" />
          <T v="label">Default session</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {[25, 50, 90].map((m) => (
              <Chip key={m} label={`${m} min`} selected={defaultMinutes === m} onPress={() => setDefaultMinutes(m)} />
            ))}
          </View>
          <Button title="Save" loading={saving} disabled={!name.trim()} onPress={save} />
        </>
      ) : null}

      {!isOwner ? (
        <Card style={{ gap: 4 }}>
          <T v="label">Focus rules</T>
          <T v="caption" color={colors.muted}>
            Phone lock: {room.data.lock_policy === 'strict' ? 'strict (everything except allowed apps)' : 'members choose'} · Session goals:{' '}
            {room.data.goal_confirmation === 'peer' ? 'confirmed by the room' : 'self check-in'}
          </T>
        </Card>
      ) : null}

      {invitable.length ? (
        <>
          <T v="heading" style={{ marginTop: 8 }}>Invite friends</T>
          <Card style={{ paddingVertical: 4 }}>
            {invitable.slice(0, 10).map((f, i) => (
              <View key={f.user_id}>
                {i ? <Divider /> : null}
                <Row style={{ paddingVertical: 10 }}>
                  <Avatar id={f.user_id} name={f.display_name || f.username} path={f.avatar_path} size={36} />
                  <T v="label" style={{ flex: 1 }}>{f.display_name || f.username}</T>
                  <Button title="Invite" kind="secondary" style={{ minHeight: 36, paddingHorizontal: 14 }} loading={inviting === f.user_id} onPress={() => invite(f.user_id)} />
                </Row>
              </View>
            ))}
          </Card>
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
