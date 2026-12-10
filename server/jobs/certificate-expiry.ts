import { certificateExpiryService } from '../modules/certificate-expiry/index.js';

const STARTUP_DELAY_MS = 15_000;
const TICK_INTERVAL_MS = 60_000;

export function startCertificateExpiryJob(onError: (error: unknown) => void) {
  const run = () => void certificateExpiryService.tick(new Date()).catch(onError);
  const startup = setTimeout(run, STARTUP_DELAY_MS);
  const timer = setInterval(run, TICK_INTERVAL_MS);
  return () => {
    clearTimeout(startup);
    clearInterval(timer);
  };
}
