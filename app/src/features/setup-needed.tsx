import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { Screen, T } from '@/ui/kit';
import { colors } from '@/ui/theme';

/** Shown instead of a broken app when Supabase env vars are missing. */
export function SetupNeeded() {
  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);
  return (
    <Screen dark>
      <T v="title" color={colors.nightText} style={{ marginTop: 40 }}>
        Rally needs its backend.
      </T>
      <T color={colors.nightSoft}>
        Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in app/.env.local (see the README), then restart the dev server.
      </T>
    </Screen>
  );
}
