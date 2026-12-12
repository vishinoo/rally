import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { useAuth } from '@/lib/auth';
import { pendingInvite } from '@/lib/pending-invite';
import { rpc } from '@/lib/supabase';
import { Button, ErrorNote, Loading, Screen, T } from '@/ui/kit';
import { colors } from '@/ui/theme';

/**
 * Universal link target: https://rally.app/i/<code> and rally://invite/<code>.
 * Shows the room preview (works for private rooms before joining), then joins
 * in one tap. Signed-out users sign in first; the code is kept for after.
 */
export default function Invite() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { session, profile } = useAuth();
  const [joining, setJoining] = useState(false);
  const preview = useQuery({
    queryKey: ['invite', code],
    enabled: !!code,
    queryFn: async () => (await rpc<{ id: string; name: string; description: string; member_count: number; owner_name: string }[]>('room_preview', { p_code: code }))[0] ?? null,
  });

  const join = async () => {
    if (!session) {
      await pendingInvite.set(code);
      router.replace('/welcome');
      return;
    }
    if (!profile?.onboarded_at) {
      await pendingInvite.set(code);
      router.replace('/onboarding');
      return;
    }
    setJoining(true);
    try {
      const room = await rpc<{ id: string }>('join_room_by_code', { p_code: code });
      router.replace(`/room/${room.id}`);
    } catch (e) {
      Alert.alert('Could not join', (e as Error).message);
    } finally {
      setJoining(false);
    }
  };

  return (
    <Screen dark edges={['top', 'bottom']}>
      {preview.isLoading ? (
        <Loading dark />
      ) : preview.error || !preview.data ? (
        <ErrorNote dark message="This invite link is invalid or the room was archived." onRetry={() => router.replace('/')} />
      ) : (
        <View style={{ gap: 14, marginTop: 60 }}>
          <T v="caption" color={colors.nightMuted}>{preview.data.owner_name} invited you to study</T>
          <T v="display" color={colors.nightText}>{preview.data.name}</T>
          {preview.data.description ? <T color={colors.nightSoft}>{preview.data.description}</T> : null}
          <T color={colors.nightMuted}>{preview.data.member_count} {preview.data.member_count === 1 ? 'member' : 'members'}</T>
          <Button title={session ? 'Join room' : 'Sign in to join'} kind="light" loading={joining} onPress={join} style={{ marginTop: 20 }} />
          <Button title="Not now" kind="nightGhost" onPress={() => router.replace('/')} />
        </View>
      )}
    </Screen>
  );
}
