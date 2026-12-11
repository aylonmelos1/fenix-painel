const STARTUP_DELAY_MS = 10_000;
const TICK_INTERVAL_MS = 60_000;

export function startSyncJob(runDueSyncs: () => Promise<void>) {
  const run = () => void runDueSyncs();
  const startup = setTimeout(run, STARTUP_DELAY_MS);
  const timer = setInterval(run, TICK_INTERVAL_MS);
  return () => {
    clearInterval(timer);
    clearTimeout(startup);
  };
}
