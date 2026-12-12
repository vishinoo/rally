'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { isConfigured, supabase } from '@/lib/supabase';

interface Analytics {
  generated_at: string;
  dau: number;
  wau: number;
  daily: { day: string; active: number; sessions_started: number; sessions_completed: number }[];
  totals: Record<string, number> | null;
  rooms_created: number;
  avg_participants_per_room_session: number | null;
  retention_7d: number | null;
  retention_cohort_size: number;
}

/** Admin-only. The admin_analytics RPC refuses anyone whose profile isn't is_admin. */
export default function AdminAnalytics() {
  const [session, setSession] = useState<Session | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isConfigured) return;
    supabase().auth.getSession().then(({ data: d }) => setSession(d.session));
    const { data: sub } = supabase().auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    const { data: d, error: e } = await supabase().rpc('admin_analytics', { p_days: days });
    setBusy(false);
    if (e) {
      setData(null);
      return setError(/admins only/.test(e.message) ? 'This account is not an admin.' : e.message);
    }
    setData(d as Analytics);
  }, [days]);

  useEffect(() => {
    if (session) load();
  }, [session, load]);

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error: err } = await supabase().auth.signInWithPassword({ email, password });
    setBusy(false);
    if (err) setError(err.message);
  }

  if (!isConfigured) return <main><h1>Not configured</h1><p>Set the Supabase environment variables for this site.</p></main>;

  return (
    <main style={{ maxWidth: 760 }}>
      <a className="brand" href="/">Rally</a>
      <h1>Analytics</h1>
      {!session ? (
        <form className="stack" onSubmit={signIn}>
          <p>Admins only. Sign in with your Rally email and password.</p>
          <label>Email<input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label>Password<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          {error ? <p className="error">{error}</p> : null}
          <button className="btn" disabled={busy}>Sign in</button>
        </form>
      ) : (
        <div className="stack">
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {[7, 30, 90].map((d) => (
              <button key={d} className="btn secondary" style={{ width: 'auto', minHeight: 40, fontWeight: d === days ? 700 : 400 }} onClick={() => setDays(d)}>
                {d} days
              </button>
            ))}
            <span style={{ flex: 1 }} />
            <button className="btn secondary" style={{ width: 'auto', minHeight: 40 }} onClick={() => supabase().auth.signOut()}>Sign out</button>
          </div>
          {error ? <p className="error">{error}</p> : null}
          {busy && !data ? <p>Loading…</p> : null}
          {data ? (
            <>
              <div className="grid">
                <div className="card stat"><b>{data.dau}</b>Daily active</div>
                <div className="card stat"><b>{data.wau}</b>Weekly active</div>
                <div className="card stat"><b>{data.rooms_created}</b>Rooms created ({days}d)</div>
                <div className="card stat"><b>{data.avg_participants_per_room_session ?? '–'}</b>Avg people per room session</div>
                <div className="card stat">
                  <b>{data.retention_7d === null ? '–' : `${Math.round(data.retention_7d * 100)}%`}</b>
                  7-day retention {data.retention_7d === null ? `(needs 20+ signups in cohort, have ${data.retention_cohort_size})` : `(cohort ${data.retention_cohort_size})`}
                </div>
              </div>
              <h2>By day</h2>
              <table>
                <thead><tr><th>Day</th><th>Active</th><th>Sessions started</th><th>Completed</th></tr></thead>
                <tbody>
                  {data.daily.length === 0 ? <tr><td colSpan={4}>No events yet.</td></tr> : null}
                  {[...data.daily].reverse().map((d) => (
                    <tr key={d.day}><td>{d.day}</td><td>{d.active}</td><td>{d.sessions_started}</td><td>{d.sessions_completed}</td></tr>
                  ))}
                </tbody>
              </table>
              <h2>Events</h2>
              <table>
                <tbody>
                  {Object.entries(data.totals ?? {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
                    <tr key={k}><td>{k.replace(/_/g, ' ')}</td><td>{v}</td></tr>
                  ))}
                </tbody>
              </table>
              <p className="note">Generated {new Date(data.generated_at).toLocaleString()}.</p>
            </>
          ) : null}
        </div>
      )}
    </main>
  );
}
