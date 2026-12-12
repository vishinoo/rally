import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Alert, View } from 'react-native';

import { createRoomSchema, ROOM_THEMES, type CreateRoomInput } from '@/core/schemas';
import { qk } from '@/lib/queries';
import { rpc } from '@/lib/supabase';
import type { Room } from '@/lib/types';
import { Button, Chip, Field, Screen, Segmented, T } from '@/ui/kit';
import { colors, roomThemes } from '@/ui/theme';

export default function NewRoom() {
  const qc = useQueryClient();
  const { control, handleSubmit, formState } = useForm<CreateRoomInput>({
    resolver: zodResolver(createRoomSchema),
    defaultValues: { name: '', description: '', visibility: 'private', theme: 'library', rules: '' },
  });
  const theme = useWatch({ control, name: 'theme' });
  const name = useWatch({ control, name: 'name' });

  const submit = handleSubmit(async (v) => {
    try {
      const room = await rpc<Room>('create_room', {
        p_name: v.name,
        p_description: v.description,
        p_visibility: v.visibility,
        p_theme: v.theme,
        p_rules: v.rules,
      });
      qc.invalidateQueries({ queryKey: qk.myRooms });
      router.dismiss();
      router.push(`/room/${room.id}`);
    } catch (e) {
      Alert.alert('Could not create room', (e as Error).message);
    }
  });

  return (
    <Screen edges={['top', 'bottom']}>
      <T v="title" style={{ marginTop: 8 }}>New room</T>
      <View style={{ height: 90, borderRadius: 22, backgroundColor: roomThemes[theme].bg, padding: 16, justifyContent: 'flex-end' }}>
        <T v="title" color={roomThemes[theme].fg} style={{ fontSize: 26 }}>{name || 'Your room'}</T>
      </View>
      <Controller control={control} name="name" render={({ field, fieldState }) => <Field label="Name" value={field.value} onChangeText={field.onChange} error={fieldState.error?.message} maxLength={60} />} />
      <Controller control={control} name="description" render={({ field }) => <Field label="Description (optional)" value={field.value} onChangeText={field.onChange} maxLength={280} multiline />} />
      <T v="caption" color={colors.muted}>Look</T>
      <Controller
        control={control}
        name="theme"
        render={({ field }) => (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {ROOM_THEMES.map((t) => (
              <Chip key={t} label={t[0].toUpperCase() + t.slice(1)} selected={field.value === t} onPress={() => field.onChange(t)} />
            ))}
          </View>
        )}
      />
      <Controller
        control={control}
        name="visibility"
        render={({ field }) => (
          <View style={{ gap: 6 }}>
            <Segmented value={field.value} onChange={field.onChange} options={[{ value: 'private', label: 'Private' }, { value: 'public', label: 'Public' }]} />
            <T v="caption" color={colors.muted}>
              {field.value === 'private' ? 'Only people with your invite link can find and join it.' : 'Anyone on Rally can find and join it. You can remove or ban members.'}
            </T>
          </View>
        )}
      />
      <Controller control={control} name="rules" render={({ field }) => <Field label="Room rules (optional)" value={field.value} onChangeText={field.onChange} placeholder="e.g. Cameras optional. Chat only on breaks." maxLength={1000} multiline />} />
      <Button title="Create room" loading={formState.isSubmitting} onPress={() => submit()} />
    </Screen>
  );
}
