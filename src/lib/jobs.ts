import { connectDb } from "./db";
import { Session } from "./models";
import { completeSession } from "./manage";
import { syncLeetcode } from "./leetcode";

/** Sessions that have ended are closed and everyone who never checked in is recorded as absent. */
export async function closeEndedSessions() {
  await connectDb();
  const ended = await Session.find({ status: "SCHEDULED", endsAt: { $lt: new Date() } });
  for (const session of ended) await completeSession(session);
  return ended.length;
}

let running = false;

/** Everything that should happen on a schedule. Safe to call repeatedly; overlapping runs are skipped. */
export async function runScheduledJobs(options: { leetcode?: boolean } = { leetcode: true }) {
  if (running) return { skipped: true as const };
  running = true;
  try {
    const sessionsClosed = await closeEndedSessions();
    const { sendReminders } = await import("./reminders");
    const reminders = await sendReminders();
    const leetcode = options.leetcode ? await syncLeetcode({}) : undefined;
    return { skipped: false as const, sessionsClosed, reminders, leetcode };
  } finally {
    running = false;
  }
}
