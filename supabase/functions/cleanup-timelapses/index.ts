// Deletes timelapse clips older than 7 days from Storage, then clears their
// paths with public.clear_clip. Run it daily (see DEVELOPMENT.md); it needs the
// service role, which Edge Functions get as an env var and the app never sees.
//
//   supabase secrets set CRON_SECRET=<random string>
//   supabase functions deploy cleanup-timelapses --no-verify-jwt
//   then schedule a daily POST with header x-cron-secret (pg_cron + pg_net, or any scheduler).
import { createClient } from 'npm:@supabase/supabase-js@2';

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET');
  if (!secret || req.headers.get('x-cron-secret') !== secret) return new Response('forbidden', { status: 403 });

  const { data: clips, error } = await supabase.rpc('expired_clips');
  if (error) return Response.json({ error: error.message }, { status: 500 });
  const rows = (clips ?? []) as { session_id: string; user_id: string; clip_path: string }[];
  if (!rows.length) return Response.json({ deleted: 0 });

  let deleted = 0;
  const failed: string[] = [];
  for (let i = 0; i < rows.length; i += 100) {
    const batch = rows.slice(i, i + 100);
    const { error: rmError } = await supabase.storage.from('timelapses').remove(batch.map((r) => r.clip_path));
    if (rmError) return Response.json({ deleted, error: rmError.message }, { status: 500 });
    for (const r of batch) {
      const { error: clearError } = await supabase.rpc('clear_clip', { p_session: r.session_id, p_user: r.user_id });
      if (clearError) failed.push(r.clip_path);
      else deleted++;
    }
  }
  return Response.json({ deleted, failed }, { status: failed.length ? 207 : 200 });
});
