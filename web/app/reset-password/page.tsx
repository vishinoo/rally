'use client';

import { useEffect, useState } from 'react';
import { isConfigured, supabase } from '@/lib/supabase';

type State = 'checking' | 'ready' | 'invalid' | 'done';

/** Password reset links from Rally's emails land here. */
export default function ResetPassword() {
  const [state, setState] = useState<State>('checking');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isConfigured) return setState('invalid');
    const sb = supabase();
    const { data: sub } = sb.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || session) setState('ready');
    });
    const hashError = new URLSearchParams(window.location.hash.slice(1)).get('error_description');
    if (hashError) setState('invalid');
    // Session from the link fragment is picked up on load; if nothing arrives, the link is bad.
    const t = setTimeout(() => sb.auth.getSession().then(({ data }) => setState((s) => (s === 'checking' ? (data.session ? 'ready' : 'invalid') : s))), 1500);
    return () => {
      clearTimeout(t);
      sub.subscription.unsubscribe();
    };
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) return setError('At least 8 characters.');
    setBusy(true);
    setError(null);
    const { error: err } = await supabase().auth.updateUser({ password });
    setBusy(false);
    if (err) return setError(err.message);
    await supabase().auth.signOut();
    setState('done');
  }

  return (
    <main>
      <a className="brand" href="/">Rally</a>
      {state === 'checking' ? <p style={{ marginTop: 32 }}>Checking your link…</p> : null}
      {state === 'invalid' ? (
        <>
          <h1>This link has expired.</h1>
          <p>Reset links work once and for a short time. Request a new one from the Rally app.</p>
        </>
      ) : null}
      {state === 'ready' ? (
        <form className="stack" onSubmit={save}>
          <h1>Choose a new password.</h1>
          <label>
            New password
            <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {error ? <p className="error">{error}</p> : null}
          <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
        </form>
      ) : null}
      {state === 'done' ? (
        <>
          <h1>Password updated.</h1>
          <p>Open Rally and sign in with your new password.</p>
          <a className="btn" href="rally://">Open Rally</a>
        </>
      ) : null}
    </main>
  );
}
