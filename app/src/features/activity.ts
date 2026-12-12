import type { ActivityEvent } from '@/lib/types';
import { formatDuration } from '@/core/timer';

/** Human sentence (after the actor's name) for an activity event. */
export function activityText(a: Pick<ActivityEvent, 'type' | 'payload'>): string {
  const p = (a.payload ?? {}) as Record<string, unknown>;
  switch (a.type) {
    case 'room_created':
      return `created ${p.name ?? 'a room'}`;
    case 'member_joined':
      return 'joined the room';
    case 'session_started':
      return `started a ${formatDuration(Number(p.duration ?? 0))} session`;
    case 'joined_session':
      return 'joined the session';
    case 'session_ended':
      return `finished a session with ${p.participants ?? 'the'} ${Number(p.participants) === 1 ? 'person' : 'people'}`;
    case 'phone_away':
      return 'put their phone away';
    case 'lock_broken':
      return p.reason === 'emergency_unlock' ? 'used an emergency unlock' : 'turned off their phone lock';
    case 'goal_completed':
      return p.objective ? `finished “${p.objective}”` : 'finished their goal';
    case 'challenge_created':
      return `started the challenge “${p.title ?? ''}”`;
    case 'challenge_completed':
      return `completed “${p.title ?? 'a challenge'}”`;
    default:
      return a.type.replace(/_/g, ' ');
  }
}

export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}
