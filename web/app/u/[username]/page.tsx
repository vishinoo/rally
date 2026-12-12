import { appStoreUrl } from '@/lib/supabase';

/** Friend link. Profiles are private to signed-in users, so this page only offers to open the app. */
export default async function FriendLink({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const clean = username.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 24);
  return (
    <main>
      <a className="brand" href="/">Rally</a>
      <h1>Add @{clean} on Rally</h1>
      <p>Open the app to see their profile and send a friend request.</p>
      <div className="stack" style={{ marginTop: 24 }}>
        <a className="btn" href={`rally://u/${clean}`}>Open in Rally</a>
        {appStoreUrl ? <a className="btn secondary" href={appStoreUrl}>Get Rally on the App Store</a> : null}
      </div>
    </main>
  );
}
