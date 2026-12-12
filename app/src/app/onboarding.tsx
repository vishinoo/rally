import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Share, View } from 'react-native';

import { STUDY_INTERESTS, usernameSchema } from '@/core/schemas';
import { useAuth, useUserId } from '@/lib/auth';
import { pendingInvite } from '@/lib/pending-invite';
import { inviteUrl } from '@/lib/links';
import { friendlyError, rpc, supabase } from '@/lib/supabase';
import type { Room } from '@/lib/types';
import { Button, Chip, Field, ProgressBar, Screen, Segmented, T } from '@/ui/kit';
import { colors } from '@/ui/theme';

type Step = 'name' | 'school' | 'interests' | 'room' | 'invite';
const STEPS: Step[] = ['name', 'school', 'interests', 'room', 'invite'];

export default function Onboarding() {
  const uid = useUserId();
  const { profile, refreshProfile } = useAuth();
  const [step, setStep] = useState<Step>('name');
  const [username, setUsername] = useState(profile?.username ? String(profile.username) : '');
  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [institution, setInstitution] = useState('');
  const [interests, setInterests] = useState<string[]>([]);
  const [roomMode, setRoomMode] = useState<'create' | 'join'>('create');
  const [roomName, setRoomName] = useState('');
  const [code, setCode] = useState('');
  const [room, setRoom] = useState<Room | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    pendingInvite.get().then((c) => {
      if (c) {
        setCode(c);
        setRoomMode('join');
      }
    });
  }, []);

  const idx = STEPS.indexOf(step);
  const next = () => {
    setError(null);
    setStep(STEPS[Math.min(idx + 1, STEPS.length - 1)]);
  };

  const saveName = async () => {
    const parsed = usernameSchema.safeParse(username);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    if (!displayName.trim()) return setError('Add the name your friends know you by');
    setBusy(true);
    const { error: e } = await supabase.from('profiles').update({ username: parsed.data, display_name: displayName.trim() }).eq('id', uid);
    setBusy(false);
    if (e) return setError(friendlyError(e));
    next();
  };

  const saveDetails = async () => {
    setBusy(true);
    const { error: e } = await supabase
      .from('profiles')
      .update({ institution: institution.trim() || null, interests, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC' })
      .eq('id', uid);
    setBusy(false);
    if (e) return setError(friendlyError(e));
    next();
  };

  const setupRoom = async () => {
    setBusy(true);
    setError(null);
    try {
      if (roomMode === 'create') {
        if (!roomName.trim()) throw new Error('Name your room');
        setRoom(await rpc<Room>('create_room', { p_name: roomName.trim(), p_description: '', p_visibility: 'private' }));
      } else {
        const c = code.trim().replace(/^.*\/i\//, '');
        if (!c) throw new Error('Paste your invite link or code');
        setRoom(await rpc<Room>('join_room_by_code', { p_code: c }));
        await pendingInvite.clear();
      }
      next();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const finish = async (goToRoom: boolean) => {
    setBusy(true);
    const { error: e } = await supabase.from('profiles').update({ onboarded_at: new Date().toISOString() }).eq('id', uid);
    setBusy(false);
    if (e) return Alert.alert('Could not finish', friendlyError(e));
    await refreshProfile();
    if (goToRoom && room) router.replace(`/room/${room.id}?start=1`);
    else router.replace('/');
  };

  const share = async () => {
    if (!room) return;
    const res = await Share.share({ message: `Study with me on Rally: ${inviteUrl(room.invite_code)}` });
    if (res.action === Share.sharedAction) rpc('record_invite_shared', { p_room: room.id }).catch(() => {});
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={{ gap: 8, marginTop: 8 }}>
        <ProgressBar value={(idx + 1) / STEPS.length} />
        <T v="caption" color={colors.muted}>Step {idx + 1} of {STEPS.length}</T>
      </View>

      {step === 'name' && (
        <>
          <T v="title">What should friends call you?</T>
          <Field label="Your name" value={displayName} onChangeText={setDisplayName} autoComplete="name" textContentType="name" />
          <Field label="Username" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} error={error ?? undefined} />
          <Button title="Continue" loading={busy} onPress={saveName} />
        </>
      )}

      {step === 'school' && (
        <>
          <T v="title">Where do you study?</T>
          <T color={colors.ink2}>Optional. It shows on your profile so classmates can find you.</T>
          <Field label="University or college" value={institution} onChangeText={setInstitution} placeholder="e.g. Hartwell College" />
          <Button title={institution.trim() ? 'Continue' : 'Skip'} kind={institution.trim() ? 'primary' : 'ghost'} onPress={next} />
        </>
      )}

      {step === 'interests' && (
        <>
          <T v="title">What are you studying?</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {STUDY_INTERESTS.map((i) => (
              <Chip key={i} label={i} selected={interests.includes(i)} onPress={() => setInterests((xs) => (xs.includes(i) ? xs.filter((x) => x !== i) : [...xs, i]))} />
            ))}
          </View>
          {error ? <T color={colors.danger}>{error}</T> : null}
          <Button title="Continue" loading={busy} onPress={saveDetails} />
        </>
      )}

      {step === 'room' && (
        <>
          <T v="title">Your first room.</T>
          <Segmented
            value={roomMode}
            onChange={setRoomMode}
            options={[
              { value: 'create', label: 'Create a room' },
              { value: 'join', label: 'I have an invite' },
            ]}
          />
          {roomMode === 'create' ? (
            <Field label="Room name" value={roomName} onChangeText={setRoomName} placeholder="e.g. The Late Library" />
          ) : (
            <Field label="Invite link or code" value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} />
          )}
          {error ? <T color={colors.danger}>{error}</T> : null}
          <Button title={roomMode === 'create' ? 'Create room' : 'Join room'} loading={busy} onPress={setupRoom} />
        </>
      )}

      {step === 'invite' && room && (
        <>
          <T v="title">Bring your friends.</T>
          <T color={colors.ink2}>Anyone with this link can join {room.name}.</T>
          <View style={{ backgroundColor: colors.card, borderRadius: 14, padding: 14 }}>
            <T v="label" selectable>{inviteUrl(room.invite_code)}</T>
          </View>
          <Button title="Share invite link" kind="forest" onPress={share} />
          <Button title="Start my first session" loading={busy} onPress={() => finish(true)} />
          <Button title="Go to home" kind="ghost" onPress={() => finish(false)} />
        </>
      )}
    </Screen>
  );
}
