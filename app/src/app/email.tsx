import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Alert } from 'react-native';

import { emailAuthSchema, type EmailAuthInput } from '@/core/schemas';
import { useAuth } from '@/lib/auth';
import { Button, Field, Screen, Segmented, T } from '@/ui/kit';
import { colors } from '@/ui/theme';

type Mode = 'signin' | 'signup' | 'reset';

export default function EmailAuth() {
  const { signInWithEmail, signUpWithEmail, sendPasswordReset } = useAuth();
  const [mode, setMode] = useState<Mode>('signin');
  const [note, setNote] = useState<string | null>(null);
  const { control, handleSubmit, formState } = useForm<EmailAuthInput>({
    resolver: zodResolver(mode === 'reset' ? emailAuthSchema.pick({ email: true }) : emailAuthSchema) as never,
    defaultValues: { email: '', password: '' },
  });

  const submit = handleSubmit(async ({ email, password }) => {
    setNote(null);
    try {
      if (mode === 'signin') {
        await signInWithEmail(email, password);
        router.dismissAll();
      } else if (mode === 'signup') {
        const { needsConfirmation } = await signUpWithEmail(email, password);
        if (needsConfirmation) setNote('Check your email to confirm your account, then come back and sign in.');
        else router.dismissAll();
      } else {
        await sendPasswordReset(email);
        setNote('If that email has an account, a reset link is on its way.');
      }
    } catch (e) {
      Alert.alert('Something went wrong', (e as Error).message);
    }
  });

  return (
    <Screen edges={['top', 'bottom']}>
      <T v="title" style={{ marginTop: 12 }}>
        {mode === 'signin' ? 'Welcome back.' : mode === 'signup' ? 'Make an account.' : 'Reset your password.'}
      </T>
      <Segmented<Mode>
        value={mode}
        onChange={(m) => {
          setMode(m);
          setNote(null);
        }}
        options={[
          { value: 'signin', label: 'Sign in' },
          { value: 'signup', label: 'Sign up' },
          { value: 'reset', label: 'Forgot' },
        ]}
      />
      <Controller
        control={control}
        name="email"
        render={({ field, fieldState }) => (
          <Field
            label="Email"
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
          />
        )}
      />
      {mode !== 'reset' ? (
        <Controller
          control={control}
          name="password"
          render={({ field, fieldState }) => (
            <Field
              label="Password"
              secureTextEntry
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              textContentType={mode === 'signup' ? 'newPassword' : 'password'}
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={fieldState.error?.message}
            />
          )}
        />
      ) : null}
      {note ? <T color={colors.forest}>{note}</T> : null}
      <Button
        title={mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link'}
        loading={formState.isSubmitting}
        onPress={() => submit()}
      />
    </Screen>
  );
}
