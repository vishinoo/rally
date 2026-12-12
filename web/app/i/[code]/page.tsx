import type { Metadata } from 'next';
import { appStoreUrl, isConfigured, supabase } from '@/lib/supabase';

interface Preview { id: string; name: string; description: string; member_count: number; owner_name: string }

async function load(code: string): Promise<Preview | null> {
  if (!isConfigured || !/^[a-z0-9]{4,32}$/i.test(code)) return null;
  const { data } = await supabase().rpc('room_preview', { p_code: code });
  return (data as Preview[] | null)?.[0] ?? null;
}

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const room = await load((await params).code);
  return room ? { title: `Join “${room.name}” on Rally`, description: `${room.owner_name} invited you to study together.` } : { title: 'Rally invite' };
}

/** Invite link. With the app installed, iOS opens Rally directly (universal link) and this page is never shown. */
export default async function Invite({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const room = await load(code);
  return (
    <main>
      <a className="brand" href="/">Rally</a>
      {room ? (
        <>
          <p className="note" style={{ marginTop: 32 }}>{room.owner_name} invited you to</p>
          <h1>{room.name}</h1>
          {room.description ? <p>{room.description}</p> : null}
          <p><span className="pill">{room.member_count} {Number(room.member_count) === 1 ? 'member' : 'members'}</span></p>
          <div className="stack" style={{ marginTop: 24 }}>
            <a className="btn" href={`rally://invite/${encodeURIComponent(code)}`}>Open in Rally</a>
            {appStoreUrl ? <a className="btn secondary" href={appStoreUrl}>Get Rally on the App Store</a> : null}
          </div>
          <p className="note" style={{ marginTop: 16 }}>
            {appStoreUrl ? 'New to Rally? Install it, then open this link again.' : 'Rally is in testing. Ask whoever sent this for a TestFlight invite.'}
          </p>
        </>
      ) : (
        <>
          <h1>This invite doesn&rsquo;t work.</h1>
          <p>The link may be mistyped, or the room was archived. Ask for a new link.</p>
        </>
      )}
    </main>
  );
}
