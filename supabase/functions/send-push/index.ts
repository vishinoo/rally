// Sends an Expo push for each new row in public.notifications.
//
// Wire-up (once per project, see DEVELOPMENT.md):
//   1. supabase secrets set PUSH_WEBHOOK_SECRET=<random string>
//   2. supabase functions deploy send-push --no-verify-jwt
//   3. Dashboard → Database → Webhooks: on INSERT into public.notifications,
//      POST to /functions/v1/send-push with header x-webhook-secret: <same string>.
//
// Uses the service role (available to Edge Functions as an env var, never
// shipped to the app) only to read the recipient's push tokens and the actor's name.
import { createClient } from 'npm:@supabase/supabase-js@2';

interface NotificationRow {
  id: string;
  user_id: string;
  actor_id: string | null;
  type: string;
  payload: Record<string, unknown>;
}

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

function text(type: string, who: string, p: Record<string, unknown>): { title: string; body: string } | null {
  const room = p.room_name ? `“${p.room_name}”` : 'a room';
  const title = p.title ? `“${p.title}”` : 'a challenge';
  switch (type) {
    case 'friend_request': return { title: 'Friend request', body: `${who} wants to be friends.` };
    case 'friend_accepted': return { title: 'New friend', body: `${who} accepted your friend request.` };
    case 'room_invite': return { title: 'Room invite', body: `${who} invited you to ${room}.` };
    case 'friend_joined_room': return { title: 'Rally', body: `${who} joined ${room}.` };
    case 'group_session_started': return { title: 'Session started', body: `${who} started a session in ${room}. Join in.` };
    case 'group_session_completed': return { title: 'Break time', body: `Session finished in ${room}. Check in on your goal.` };
    case 'challenge_invite': return { title: 'New challenge', body: `${who} challenged you: ${title}.` };
    case 'challenge_accepted': return { title: 'Challenge accepted', body: `${who} accepted ${title}.` };
    case 'challenge_completed': return { title: 'Challenge update', body: `${who} finished ${title}${p.points ? ` and won ${p.points} points` : ''}.` };
    case 'challenge_lost': return { title: 'Challenge missed', body: `You missed ${title}${p.points ? `: −${p.points} points` : ''}.` };
    case 'vote_requested': return { title: 'Your vote is needed', body: `${who} submitted proof for ${title}.` };
    case 'submission_rejected': return { title: 'Proof not approved', body: `Your proof for ${title} wasn't approved. You can submit again.` };
    case 'goal_confirm_requested': return { title: 'Confirm a goal', body: `${who} says they finished “${p.objective || 'their goal'}”. You were there: confirm it?` };
    case 'goal_confirmed': return p.status === 'unverified'
      ? { title: 'Goal counted', body: `Nobody answered in time, so “${p.objective || 'your goal'}” counts as unconfirmed.` }
      : { title: 'Goal confirmed', body: `Your room confirmed you finished “${p.objective || 'your goal'}”.` };
    case 'goal_disputed': return { title: 'Goal not confirmed', body: `Your room didn't confirm “${p.objective || 'your goal'}”.` };
    case 'achievement_earned': return { title: 'Achievement earned', body: p.name ? String(p.name) : 'You earned an achievement.' };
    default: return null;
  }
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('PUSH_WEBHOOK_SECRET');
  if (!secret || req.headers.get('x-webhook-secret') !== secret) return new Response('forbidden', { status: 403 });

  const body = await req.json().catch(() => null);
  const n: NotificationRow | undefined = body?.record;
  if (!n?.user_id) return new Response('no record', { status: 400 });

  const [{ data: tokens }, { data: actor }] = await Promise.all([
    supabase.from('push_tokens').select('token').eq('user_id', n.user_id),
    n.actor_id ? supabase.from('profiles').select('display_name, username').eq('id', n.actor_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (!tokens?.length) return Response.json({ sent: 0 });

  const who = actor ? (actor.display_name?.trim() || actor.username) : 'Someone';
  const msg = text(n.type, who, n.payload ?? {});
  if (!msg) return Response.json({ sent: 0, reason: 'unknown type' });

  const res = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(
      tokens.map((t) => ({ to: t.token, title: msg.title, body: msg.body, sound: 'default', data: { type: n.type, payload: n.payload } })),
    ),
  });
  const result = await res.json().catch(() => ({}));

  // Drop tokens Expo says are dead so we stop sending to them.
  const tickets: { status: string; details?: { error?: string } }[] = result?.data ?? [];
  const dead = tokens.filter((_, i) => tickets[i]?.details?.error === 'DeviceNotRegistered').map((t) => t.token);
  if (dead.length) await supabase.from('push_tokens').delete().eq('user_id', n.user_id).in('token', dead);

  return Response.json({ sent: tokens.length - dead.length });
});
