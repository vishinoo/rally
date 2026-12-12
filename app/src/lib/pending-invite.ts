import * as SecureStore from 'expo-secure-store';

const KEY = 'rally.pendingInvite';

/** Remember an invite code opened before sign-in, so onboarding can join it. */
export const pendingInvite = {
  set: (code: string) => SecureStore.setItemAsync(KEY, code),
  get: () => SecureStore.getItemAsync(KEY),
  clear: () => SecureStore.deleteItemAsync(KEY),
};
