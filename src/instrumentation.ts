/**
 * In a long-running Node server, scheduled work runs in-process: ended sessions are closed every
 * five minutes and LeetCode profiles are refreshed every six hours. On serverless hosts, where
 * timers do not survive, set SCHEDULER=off and call the two /api/cron endpoints externally.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.SCHEDULER === "off" || !process.env.MONGODB_URI) return;
  const globals = globalThis as typeof globalThis & { cohortlyScheduler?: boolean };
  if (globals.cohortlyScheduler) return;
  globals.cohortlyScheduler = true;

  const { runMaintenanceJobs, runLeetcodeJob } = await import("./lib/jobs");
  const maintain = () => runMaintenanceJobs().catch(error => console.error("Scheduled maintenance failed", error));
  const syncLeetcode = () => runLeetcodeJob().catch(error => console.error("Scheduled LeetCode sync failed", error));
  const minute = 60_000;
  setInterval(maintain, 5 * minute).unref();
  setInterval(syncLeetcode, 6 * 60 * minute).unref();
  setTimeout(maintain, 15_000).unref();
}
