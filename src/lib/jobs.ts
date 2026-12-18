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

let maintenanceRunning = false;
let leetcodeRunning = false;

/** Closes sessions and sends reminders. Overlapping maintenance runs are skipped. */
export async function runMaintenanceJobs() {
  if (maintenanceRunning) return { skipped: true as const };
  maintenanceRunning = true;
  try {
    const sessionsClosed = await closeEndedSessions();
    const { sendReminders } = await import("./reminders");
    const reminders = await sendReminders();
    return { skipped: false as const, sessionsClosed, reminders };
  } finally {
    maintenanceRunning = false;
  }
}

/** Refreshes connected LeetCode accounts. Overlapping synchronization runs are skipped. */
export async function runLeetcodeJob() {
  if (leetcodeRunning) return { skipped: true as const };
  leetcodeRunning = true;
  try {
    return { skipped: false as const, leetcode: await syncLeetcode({}) };
  } finally {
    leetcodeRunning = false;
  }
}
