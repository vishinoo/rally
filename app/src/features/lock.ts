import * as Focus from '../../modules/rally-focus';
import { lockModeFor, lockScope, selectionTotal, type LockPolicy } from '@/core/goals';
import { rpc } from '@/lib/supabase';

export class EmptyBlockListError extends Error {
  constructor() {
    super('Pick at least one app to block, or switch to Strict in Focus settings.');
    this.name = 'EmptyBlockListError';
  }
}

/**
 * Phone-away for a session, shared by rooms and solo.
 *  - Screen Time available and approved: locks in the device's preferred mode (block list or
 *    strict), or strict when the room requires it. An empty block list opens Apple's picker first.
 *  - Otherwise: the honor system ("phone down"), which earns no points.
 * If the server rejects the change, the device lock is lifted again so the phone is never
 * locked without the session knowing.
 */
export async function putPhoneAway(opts: {
  sessionId: string;
  endsAtIso: string;
  roomName: string;
  policy?: LockPolicy | null;
}): Promise<'screen_time' | 'honor'> {
  if (Focus.isLockSupported()) {
    let status = Focus.getAuthorizationStatus();
    if (status === 'notDetermined') status = await Focus.requestAuthorization();
    if (status === 'approved') {
      const mode = lockModeFor(opts.policy, Focus.getPreferredMode());
      if (mode === 'block' && selectionTotal(Focus.getSelectionCounts('block')) === 0) {
        const picked = await Focus.pickApps('block');
        if (selectionTotal(picked) === 0) throw new EmptyBlockListError();
      }
      const blocked = await Focus.startLock({ sessionId: opts.sessionId, endsAtIso: opts.endsAtIso, roomName: opts.roomName, mode });
      try {
        await rpc('set_phone_away', {
          p_session: opts.sessionId,
          p_on: true,
          p_mode: 'screen_time',
          p_scope: lockScope(mode),
          p_blocked: mode === 'block' ? blocked : null,
        });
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
