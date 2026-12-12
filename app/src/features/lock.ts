import * as Focus from '../../modules/rally-focus';
import { rpc } from '@/lib/supabase';

/**
 * Phone-away for a session, shared by rooms and solo. Uses the Screen Time
 * lock when it is available and approved, otherwise the honor system.
 * If the server rejects the change, the device lock is lifted again so the
 * phone is never locked without the session knowing.
 */
export async function putPhoneAway(opts: { sessionId: string; endsAtIso: string; roomName: string }): Promise<'screen_time' | 'honor'> {
  if (Focus.isAvailable()) {
    let status = Focus.getAuthorizationStatus();
    if (status === 'notDetermined') status = await Focus.requestAuthorization();
    if (status === 'approved') {
      await Focus.startLock(opts);
      try {
        await rpc('set_phone_away', { p_session: opts.sessionId, p_on: true, p_mode: 'screen_time' });
      } catch (e) {
        await Focus.stopLock('ended').catch(() => {});
        throw e;
      }
      return 'screen_time';
    }
  }
  await rpc('set_phone_away', { p_session: opts.sessionId, p_on: true, p_mode: 'honor' });
  return 'honor';
}

/** Lift the device lock only if it belongs to this session (another screen's lock is left alone). */
export async function releaseLockFor(sessionId: string | null | undefined): Promise<void> {
  if (!sessionId) return;
  const lock = Focus.getLockState();
  if (lock.locked && lock.sessionId === sessionId) await Focus.stopLock('ended').catch(() => {});
}

/** Emergency unlock: lift the lock, then tell the room. */
export async function emergencyUnlock(sessionId: string): Promise<void> {
  await Focus.stopLock('emergency').catch(() => {});
  await rpc('report_lock_broken', { p_session: sessionId, p_reason: 'emergency_unlock' });
}
