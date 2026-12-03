import { useCallback, useRef } from 'react';

/** How long after an accepted click a repeat is ignored: a double click, not a deliberate second press. */
export const CLICK_THROTTLE_MS = 300;

/**
 * A gate that opens at most once per `ms`: it returns true for an accepted call and
 * false for a repeat inside the window. performance.now, not Date.now, because a
 * system clock set backwards would otherwise keep the gate shut until it caught up.
 */
export function useThrottleGate(ms = CLICK_THROTTLE_MS) {
  const last = useRef(Number.NEGATIVE_INFINITY);
  return useCallback(() => {
    const now = performance.now();
    if (now - last.current < ms) return false;
    last.current = now;
    return true;
  }, [ms]);
}

/**
 * `fn`, but at most once per `ms`. The first call runs at once; calls inside the
 * window are dropped, not delayed. For raw `<button>`s and keyboard shortcuts that
 * write data; the shared `Button` already throttles its own clicks. Give every way
 * of doing one action (Enter, the send button, a suggestion) the same throttled
 * function, so pressing two of them in a row still runs it once.
 */
export function useThrottledCallback<A extends unknown[]>(fn: (...args: A) => void, ms = CLICK_THROTTLE_MS) {
  const pass = useThrottleGate(ms);
  return useCallback((...args: A) => {
    if (pass()) fn(...args);
  }, [pass, fn]);
}
