import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert } from 'react-native';

import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Button, Field, Screen, T } from '@/ui/kit';
import { colors } from '@/ui/theme';

/**
 * Deep link target rally://reset-password?code=... (or the web page
 * forwards here). Exchanges the recovery code for a session, then sets
 * the new password.
 */
export default function ResetPassword() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  const { updatePassword, session } = useAuth();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (code && !session) {
      supabase.auth.exchangeCodeForSession(code).then(({ error: e }) => {
        if (e) setError('This reset link has expired. Request a new one.');
      });
    }
  }, [code, session]);

  const save = async () => {
    if (password.length < 8) {
      setError('At least 8 characters');
      return;
    }
    setBusy(true);
    try {
      await updatePassword(password);
      Alert.alert('Password updated');
      router.replace('/');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <T v="title" style={{ marginTop: 24 }}>Choose a new password.</T>
      <Field label="New password" secureTextEntry textContentType="newPassword" value={password} onChangeText={setPassword} error={error ?? undefined} />
      <Button title="Save password" loading={busy} disabled={!session} onPress={save} />
      {!session && !error ? <T color={colors.muted}>Checking your reset link…</T> : null}
    </Screen>
  );
}
