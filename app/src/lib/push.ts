import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { supabase } from './supabase';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: true,
  }),
});

/** Where a notification (push or in-app) should take you. */
export function routeForNotification(type: string, payload: Record<string, unknown>): string | null {
  if (payload.room_id && ['room_invite', 'friend_joined_room', 'group_session_started', 'group_session_completed'].includes(type)) {
    return `/room/${payload.room_id}`;
  }
  if (payload.challenge_id) return `/challenge/${payload.challenge_id}`;
  if (type === 'friend_request' || type === 'friend_accepted') return '/friends';
  if (type === 'achievement_earned') return '/me';
  return null;
}

/**
 * Registers the Expo push token for the signed-in user. Needs a development
 * or production build with an EAS projectId; silently skipped otherwise
 * (in-app notifications still work through Realtime).
 */
export function usePushRegistration(enabled: boolean) {
  useEffect(() => {
    if (!enabled || !Device.isDevice || Platform.OS === 'web') return;
    let cancelled = false;
    (async () => {
      const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
      if (!projectId) return;
      const { status } = await Notifications.getPermissionsAsync();
      let final = status;
      if (status !== 'granted') final = (await Notifications.requestPermissionsAsync()).status;
      if (final !== 'granted' || cancelled) return;
      const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
      const { data } = await supabase.auth.getUser();
      if (!data.user || cancelled) return;
      await supabase.from('push_tokens').upsert({ user_id: data.user.id, token, platform: Platform.OS, updated_at: new Date().toISOString() });
    })().catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener((resp) => {
      const content = resp.notification.request.content.data as { type?: string; payload?: Record<string, unknown> };
      const href = content?.type ? routeForNotification(content.type, content.payload ?? {}) : null;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (href) router.push(href as any);
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [enabled]);
}
