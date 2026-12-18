import { connectDb } from "./db";
import { Assignment, Cohort, Institution, Reminder, Session, Submission, User } from "./models";
import { notify } from "./notify";
import { DEFAULT_SETTINGS } from "./settings";
import { effectiveDeadline } from "./services";

/** True the first time a key is seen, so each reminder goes out exactly once. */
async function firstTime(key: string) {
  try { await Reminder.create({ key }); return true; } catch { return false; }
}

const SESSION_LEAD_MS = 60 * 60_000;
const WAITING = ["SUBMITTED", "AWAITING_INSTRUCTOR_REVIEW", "RESUBMITTED"];

/** Deadline, session and stale-review nudges. Safe to run as often as you like. */
export async function sendReminders(now = new Date()) {
  await connectDb();
  let sent = 0;
  const institutions = await Institution.find().select("settings.reminderHours settings.staleReviewDays").lean();

  for (const institution of institutions) {
    const institutionId = institution._id;
    const reminderHours = institution.settings?.reminderHours ?? DEFAULT_SETTINGS.reminderHours;
    const staleDays = institution.settings?.staleReviewDays ?? DEFAULT_SETTINGS.staleReviewDays;

    // 1. Students with unfinished problems on an assignment that is due soon.
    const horizon = new Date(now.getTime() + reminderHours * 3_600_000);
    const assignments = await Assignment.find({ institutionId, $or: [{ deadline: { $gt: now, $lte: horizon } }, { "extensions.deadline": { $gt: now, $lte: horizon } }] }).lean();
    for (const a of assignments) {
      const students = await User.find({ institutionId, cohortId: a.cohortId, role: "STUDENT", status: "ACTIVE" }).distinct("_id");
      const submitted = await Submission.find({ assignmentId: a._id }).select("studentId problemId").lean();
      for (const id of students.map(String)) {
        const deadline = effectiveDeadline(a, id);
        if (!deadline || deadline <= now || deadline > horizon) continue;
        const missing = (a.problems?.length ?? 0) - submitted.filter((s: { studentId: unknown }) => String(s.studentId) === id).length;
        if (missing <= 0 || !(await firstTime(`deadline:${a._id}:${id}:${deadline.getTime()}`))) continue;
        await notify([id], { type: "REMINDER", title: `Due soon: ${a.title}`, message: `${missing} ${missing === 1 ? "problem" : "problems"} left. Due ${deadline.toUTCString()}.`, link: `/assignments/${a._id}` });
        sent += 1;
      }
    }

    // 2. Everyone involved in a session that starts within the hour.
    const sessions = await Session.find({ institutionId, status: "SCHEDULED", startsAt: { $gt: now, $lte: new Date(now.getTime() + SESSION_LEAD_MS) } }).lean();
    for (const s of sessions) {
      if (!(await firstTime(`session:${s._id}:${new Date(s.startsAt).getTime()}`))) continue;
      const students = await User.find({ institutionId, cohortId: s.cohortId, role: "STUDENT", status: "ACTIVE" }).distinct("_id");
      await notify([...students, s.instructorId], { type: "REMINDER", title: `Starting soon: ${s.title}`, message: `${s.location || "Online"} · ${new Date(s.startsAt).toUTCString()}`, link: `/sessions/${s._id}` });
      sent += 1;
    }

    // 3. Instructors with submissions that have waited too long.
    const stale = await Submission.find({ institutionId, status: { $in: WAITING }, updatedAt: { $lt: new Date(now.getTime() - staleDays * 86_400_000) } }).select("cohortId updatedAt").lean();
    const byCohort = new Map<string, number>();
    for (const s of stale) if (await firstTime(`stale:${s._id}:${new Date(s.updatedAt).getTime()}`)) byCohort.set(String(s.cohortId), (byCohort.get(String(s.cohortId)) ?? 0) + 1);
    for (const [cohortId, count] of byCohort) {
      const cohort = await Cohort.findById(cohortId).select("instructorIds name").lean();
      const assigned = await User.find({ institutionId, cohortId, role: "INSTRUCTOR", status: "ACTIVE" }).distinct("_id");
      await notify([...(cohort?.instructorIds ?? []), ...assigned], { type: "REMINDER", title: `${count} ${count === 1 ? "submission has" : "submissions have"} waited over ${staleDays} days`, message: cohort?.name, link: "/submissions?status=waiting" });
      sent += 1;
    }
  }
  return sent;
}
