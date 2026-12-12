import { appStoreUrl } from '@/lib/supabase';

export default function Home() {
  return (
    <main>
      <a className="brand" href="/">Rally</a>
      <h1>Study with your friends, and actually get work done.</h1>
      <p>
        Rally is an iPhone app for studying in groups. Join a room, say what you&rsquo;re working on, and focus to one shared timer
        with your phone locked. Talk on the breaks. Points have no cash value; they&rsquo;re for bragging rights.
      </p>
      <div className="stack" style={{ marginTop: 24 }}>
        {appStoreUrl ? (
          <a className="btn" href={appStoreUrl}>Get Rally on the App Store</a>
        ) : (
          <p className="note">Rally is in testing and not on the App Store yet.</p>
        )}
        <a className="btn secondary" href="https://vishinoo.github.io/rally/">See the screens</a>
      </div>
    </main>
  );
}
