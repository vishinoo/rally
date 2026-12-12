const site = process.env.EXPO_PUBLIC_SITE_URL ?? 'https://rally.app';

/** Shareable room invite URL (universal link; the web page falls back to the App Store). */
export function inviteUrl(code: string): string {
  return `${site.replace(/\/$/, '')}/i/${code}`;
}

/** Shareable friend link. */
export function friendUrl(username: string): string {
  return `${site.replace(/\/$/, '')}/u/${username}`;
}
