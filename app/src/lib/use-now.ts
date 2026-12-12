import { useEffect, useState } from 'react';

/**
 * Re-render every `intervalMs` with the current device time. Display only:
 * session state is always derived from server timestamps (see core/timer).
 */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
