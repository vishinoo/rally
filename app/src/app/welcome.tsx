import * as AppleAuthentication from 'expo-apple-authentication';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/lib/auth';
import { Avatar, Button, T } from '@/ui/kit';
import { colors, fonts, radius } from '@/ui/theme';

const CLUSTER = [
  { id: 'ma', name: 'Maya A', x: 60, y: 30, s: 64 },
  { id: 'th', name: 'Theo H', x: 200, y: 0, s: 52 },
  { id: 'pr', name: 'Priya R', x: 270, y: 96, s: 76 },
  { id: 'jo', name: 'Jonah O', x: 40, y: 150, s: 50 },
  { id: 'le', name: 'Lena E', x: 230, y: 210, s: 44 },
];

export default function Welcome() {
  const { signInWithApple } = useAuth();
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'ios') AppleAuthentication.isAvailableAsync().then(setAppleAvailable).catch(() => {});
  }, []);

  const apple = async () => {
    setBusy(true);
    try {
      await signInWithApple();
    } catch (e) {
      Alert.alert('Sign in failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.night }}>
      <View style={{ flex: 1, paddingHorizontal: 28, paddingBottom: 24 }}>
        <View style={{ height: 300, marginTop: 24 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {CLUSTER.map((p) => (
            <View key={p.id} style={{ position: 'absolute', left: p.x, top: p.y }}>
              <Avatar id={p.id} name={p.name} size={p.s} />
            </View>
          ))}
          <View
            style={{
              position: 'absolute', left: 120, top: 92, width: 126, height: 126, borderRadius: 63,
              backgroundColor: colors.nightCard, borderWidth: 1, borderColor: colors.nightLine, alignItems: 'center', justifyContent: 'center',
            }}>
            <T v="number" color={colors.nightText} style={{ fontSize: 38, lineHeight: 40 }}>25:00</T>
            <T v="caption" color={colors.nightMuted}>together</T>
          </View>
        </View>
        <View style={{ flex: 1 }} />
        <T style={{ fontFamily: fonts.serif, fontSize: 20 }} color={colors.brass}>Rally</T>
        <T v="display" color={colors.nightText} style={{ fontSize: 50, lineHeight: 50, marginTop: 8 }}>
          Your friends.{'\n'}Your goals.{'\n'}
          <T v="display" italic color={colors.sage} style={{ fontSize: 50, lineHeight: 50 }}>Your focus.</T>
        </T>
        <T color={colors.nightSoft} style={{ fontSize: 16, lineHeight: 23, marginTop: 14, marginBottom: 28 }}>
          Study together, stay accountable, and make it a little more competitive.
        </T>
        {appleAvailable ? (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
            buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
            cornerRadius={radius.md}
            style={{ height: 54, opacity: busy ? 0.6 : 1 }}
            onPress={busy ? () => {} : apple}
          />
        ) : null}
        <Button title="Continue with email" kind="nightGhost" style={{ marginTop: 12 }} onPress={() => router.push('/email')} />
        <Button title="Look around the demo room" kind="nightGhost" style={{ marginTop: 12, backgroundColor: 'transparent' }} onPress={() => router.push('/demo')} />
        <T v="caption" color={colors.faint} style={{ textAlign: 'center', marginTop: 12 }}>
          Got an invite link? Open it after signing in and you go straight to the room.
        </T>
      </View>
    </SafeAreaView>
  );
}
