import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Alert, Pressable, View } from 'react-native';

import { profileSchema, STUDY_INTERESTS, type ProfileInput } from '@/core/schemas';
import { useAuth, useUserId } from '@/lib/auth';
import { pickImage, uploadAvatar } from '@/lib/storage';
import { friendlyError, supabase } from '@/lib/supabase';
import { nameOf } from '@/lib/types';
import { Avatar, Button, Chip, ErrorNote, Field, Row, Screen, T } from '@/ui/kit';
import { colors } from '@/ui/theme';

export default function EditProfile() {
  const uid = useUserId();
  const { profile, refreshProfile } = useAuth();
  const [interests, setInterests] = useState<string[]>(profile?.interests ?? []);
  const [avatarPath, setAvatarPath] = useState<string | null>(profile?.avatar_path ?? null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { control, handleSubmit, formState } = useForm<ProfileInput>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      username: profile ? String(profile.username) : '',
      display_name: profile?.display_name ?? '',
      bio: profile?.bio ?? '',
      institution: profile?.institution ?? '',
    },
  });

  if (!profile) return null;

  async function changePhoto() {
    try {
      const asset = await pickImage();
      if (!asset) return;
      setUploading(true);
      const path = await uploadAvatar(uid, asset);
      const { error: e } = await supabase.from('profiles').update({ avatar_path: path }).eq('id', uid);
      if (e) throw e;
      setAvatarPath(path);
      refreshProfile();
    } catch (e) {
      Alert.alert('Photo not saved', friendlyError(e));
    } finally {
      setUploading(false);
    }
  }

  const save = handleSubmit(async (v) => {
    setError(null);
    const { error: e } = await supabase
      .from('profiles')
      .update({ username: v.username, display_name: v.display_name, bio: v.bio, institution: v.institution || null, interests })
      .eq('id', uid);
    if (e) return setError(friendlyError(e));
    await refreshProfile();
    router.back();
  });

  return (
    <Screen edges={['top', 'bottom']}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Button title="Cancel" kind="ghost" style={{ minHeight: 40 }} onPress={() => router.back()} />
        <T v="heading">Edit profile</T>
        <View style={{ width: 80 }} />
      </Row>

      <Pressable accessibilityRole="button" accessibilityLabel="Change profile photo" onPress={changePhoto} style={{ alignItems: 'center', gap: 8 }}>
        <Avatar id={uid} name={nameOf(profile)} path={avatarPath} size={96} />
        <T v="label" color={colors.forest}>{uploading ? 'Uploading…' : 'Change photo'}</T>
      </Pressable>

      <Controller control={control} name="display_name" render={({ field, fieldState }) => (
        <Field label="Name" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} autoComplete="name" />
      )} />
      <Controller control={control} name="username" render={({ field, fieldState }) => (
        <Field label="Username" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} autoCapitalize="none" autoCorrect={false} />
      )} />
      <Controller control={control} name="institution" render={({ field, fieldState }) => (
        <Field label="School or university (optional)" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} />
      )} />
      <Controller control={control} name="bio" render={({ field, fieldState }) => (
        <Field label="Bio (optional)" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} multiline style={{ minHeight: 90, textAlignVertical: 'top' }} />
      )} />

      <View style={{ gap: 8 }}>
        <T v="caption" color={colors.muted}>What you study</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {STUDY_INTERESTS.map((i) => (
            <Chip key={i} label={i} selected={interests.includes(i)} onPress={() => setInterests((xs) => (xs.includes(i) ? xs.filter((x) => x !== i) : [...xs, i]))} />
          ))}
        </View>
      </View>

      {error ? <ErrorNote message={error} /> : null}
      <Button title="Save" loading={formState.isSubmitting} onPress={() => save()} />
    </Screen>
  );
}
