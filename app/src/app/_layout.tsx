import { InstrumentSerif_400Regular, InstrumentSerif_400Regular_Italic } from '@expo-google-fonts/instrument-serif';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, useFonts } from '@expo-google-fonts/inter';
import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider, useAuth } from '@/lib/auth';
import { usePushRegistration } from '@/lib/push';
import { isSupabaseConfigured } from '@/lib/supabase';
import { colors } from '@/ui/theme';
import { SetupNeeded } from '@/features/setup-needed';

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 15_000, retry: 1 } },
});

// Refetch when the app returns to the foreground (reconnect without losing state).
AppState.addEventListener('change', (s) => focusManager.setFocused(s === 'active'));

function RootNavigator() {
  const { ready, session, profile } = useAuth();
  usePushRegistration(!!session);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;

  const signedIn = !!session;
  const onboarded = signedIn && !!profile?.onboarded_at;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.paper } }}>
      {/* Public: welcome, email auth, demo, invite links */}
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="welcome" />
        <Stack.Screen name="email" options={{ presentation: 'modal' }} />
      </Stack.Protected>
      <Stack.Screen name="demo" />
      <Stack.Screen name="invite/[code]" />
      <Stack.Screen name="i/[code]" />
      <Stack.Screen name="reset-password" />

      <Stack.Protected guard={signedIn && !onboarded}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>

      <Stack.Protected guard={onboarded}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="room/[id]" options={{ contentStyle: { backgroundColor: colors.night } }} />
        <Stack.Screen name="room/new" options={{ presentation: 'modal' }} />
        <Stack.Screen name="room/settings/[id]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="solo" options={{ contentStyle: { backgroundColor: colors.night } }} />
        <Stack.Screen name="challenge/new" options={{ presentation: 'modal' }} />
        <Stack.Screen name="challenge/[id]" />
        <Stack.Screen name="profile/[username]" />
        <Stack.Screen name="profile/edit" options={{ presentation: 'modal' }} />
        <Stack.Screen name="friends" />
        <Stack.Screen name="focus-settings" />
        <Stack.Screen name="history" />
        <Stack.Screen name="notifications" />
        <Stack.Screen name="u/[username]" />
        <Stack.Screen name="recap/[lockin]" options={{ presentation: 'fullScreenModal', contentStyle: { backgroundColor: colors.night } }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    InstrumentSerif_400Regular,
    InstrumentSerif_400Regular_Italic,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
  });
  if (!fontsLoaded) return null;
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="auto" />
        {isSupabaseConfigured ? (
          <AuthProvider>
            <RootNavigator />
          </AuthProvider>
        ) : (
          <SetupNeeded />
        )}
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
