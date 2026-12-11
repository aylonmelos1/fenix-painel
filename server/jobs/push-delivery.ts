import { dispatchPendingPushDeliveries } from '../push.js';

const TICK_INTERVAL_MS = 10_000;

export function startPushDeliveryJob(onError: () => void) {
  const timer = setInterval(() => {
    void dispatchPendingPushDeliveries().catch(onError);
  }, TICK_INTERVAL_MS);
  return () => clearInterval(timer);
}
