import { nameOf, type MiniProfile, type Notification } from '@/lib/types';

export function notificationText(n: Pick<Notification, 'type' | 'payload'>, actor: MiniProfile | null): string {
  const who = actor ? nameOf(actor) : 'Someone';
  const p = (n.payload ?? {}) as Record<string, string | number | undefined>;
  const room = p.room_name ? `“${p.room_name}”` : 'a room';
  const title = p.title ? `“${p.title}”` : 'a challenge';
  switch (n.type) {
    case 'friend_request': return `${who} wants to be friends.`;
    case 'friend_accepted': return `${who} accepted your friend request.`;
    case 'room_invite': return `${who} invited you to ${room}.`;
    case 'friend_joined_room': return `${who} joined ${room}.`;
    case 'group_session_started': return `${who} started a session in ${room}. Join in.`;
    case 'group_session_completed': return `Session finished in ${room}. Check in on your goal.`;
    case 'challenge_invite': return `${who} challenged you: ${title}.`;
    case 'challenge_accepted': return `${who} accepted ${title}.`;
    case 'challenge_completed': return `${who} finished ${title}${p.points ? ` and won ${p.points} points` : ''}.`;
    case 'challenge_lost': return `You missed ${title}${p.points ? `: −${p.points} points` : ''}.`;
    case 'vote_requested': return `${who} submitted proof for ${title}. Your vote is needed.`;
    case 'submission_rejected': return `Your proof for ${title} wasn't approved. You can submit again.`;
    case 'goal_confirm_requested': return `${who} says they finished “${p.objective || 'their goal'}”. You were there: confirm it?`;
    case 'goal_confirmed': return p.status === 'unverified'
      ? `Nobody answered in time, so “${p.objective || 'your goal'}” counts as unconfirmed.`
      : `Your room confirmed you finished “${p.objective || 'your goal'}”.`;
    case 'goal_disputed': return `Your room didn't confirm “${p.objective || 'your goal'}”.`;
    case 'achievement_earned': return `You earned an achievement${p.name ? `: ${p.name}` : ''}.`;
    default: return 'New activity.';
  }
}
