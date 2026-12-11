import { detectFenixFrontendVersion } from '../fenix.js';

const REFRESH_INTERVAL_MS = 10 * 60_000;

export function startFenixVersionJob() {
  const run = () => void detectFenixFrontendVersion({ forceRefresh: true });
  run();
  const timer = setInterval(run, REFRESH_INTERVAL_MS);
  return () => clearInterval(timer);
}
