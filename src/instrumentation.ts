/**
 * In a long-running Node server, scheduled work runs in-process: ended sessions are closed every
 * five minutes and LeetCode profiles are refreshed every six hours. On serverless hosts, where
 * timers do not survive, set SCHEDULER=off and call POST /api/cron from the platform's scheduler.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.SCHEDULER === "off" || !process.env.MONGODB_URI) return;
  const globals = globalThis as typeof globalThis & { cohortlyScheduler?: boolean };
  if (globals.cohortlyScheduler) return;
  globals.cohortlyScheduler = true;

  const { runScheduledJobs } = await import("./lib/jobs");
  const run = (leetcode: boolean) => runScheduledJobs({ leetcode }).catch(error => console.error("Scheduled jobs failed", error));
  const minute = 60_000;
  setInterval(() => run(false), 5 * minute).unref();
  setInterval(() => run(true), 6 * 60 * minute).unref();
  setTimeout(() => run(false), 15_000).unref();
}
