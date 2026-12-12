// Wraps app.json. Set RALLY_SCREEN_TIME=off to build without the Screen Time
// (Family Controls) entitlement and its two app extensions. Ad hoc builds
// (EAS "internal" distribution) can only carry that entitlement once Apple
// approves Family Controls (Distribution) for this app; until then the phone
// lock shows as unavailable in those builds and everything else works.
module.exports = ({ config }) => {
  if (process.env.RALLY_SCREEN_TIME !== 'off') return config;
  const { ['com.apple.developer.family-controls']: _omit, ...entitlements } = config.ios.entitlements ?? {};
  return {
    ...config,
    ios: { ...config.ios, entitlements },
    // The targets plugin is autolinked and runs even when left out of the list,
    // so keep it and give it a pattern that matches no target folder.
    plugins: (config.plugins ?? []).map((p) =>
      (Array.isArray(p) ? p[0] : p) === '@bacons/apple-targets' ? ['@bacons/apple-targets', { match: '__none__' }] : p,
    ),
  };
};
