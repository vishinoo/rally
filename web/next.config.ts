import type { NextConfig } from 'next';

const config: NextConfig = {
  async headers() {
    return [
      {
        // Apple fetches this without following redirects and expects JSON.
        source: '/.well-known/apple-app-site-association',
        headers: [{ key: 'Content-Type', value: 'application/json' }],
      },
    ];
  },
};

export default config;
