import { vi } from 'vitest';
import { CLICK_THROTTLE_MS } from '@/ui/useThrottledCallback';

const realNow = performance.now.bind(performance);
let offset = 0;

/**
 * Runs before every test (test/setup.ts): the click throttle's clock, performance.now,
 * reads real time plus an offset that only passClickThrottle() moves, reset each test.
 * A test that needs exact times can still mock performance.now itself.
 */
export function installClickClock() {
  offset = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => realNow() + offset);
}

/**
 * Tests click and press Enter far faster than a person. Call this right before
 * clicking or submitting the same control again on purpose (a retry after fixing
 * a field, a second chat message), to stand for the pause a person takes. The
 * 300 ms click throttle itself stays on in every test.
 */
export function passClickThrottle() {
  offset += CLICK_THROTTLE_MS;
}
