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
        await notify([id], { bulk: true, type: "REMINDER", title: `Due soon: ${a.title}`, message: `${missing} ${missing === 1 ? "problem" : "problems"} left. Due ${deadline.toUTCString()}.`, link: `/assignments/${a._id}` });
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
  sent += await sendWeeklyDigests(now);
  return sent;
}

/**
 * Once a week (from Monday, UTC), each instructor and admin gets a short summary of their cohorts:
 * who needs attention, whose activity is rising or falling, and what is waiting on them.
 */
export async function sendWeeklyDigests(now = new Date()) {
  const { weekIndex } = await import("./engage");
  const { cohortInsights } = await import("./insights");
  const { staffCohortIds } = await import("./services");
  const { listDoubts } = await import("./doubts");
  const week = weekIndex(now);
  let sent = 0;
  const staff = await User.find({ role: { $in: ["ADMIN", "INSTRUCTOR"] }, status: "ACTIVE" }).select("institutionId role cohortId name").lean();
  for (const person of staff) {
    if (!(await firstTime(`digest:${person._id}:${week}`))) continue;
    const user = { id: String(person._id), institutionId: String(person.institutionId), role: person.role, cohortId: person.cohortId ? String(person.cohortId) : undefined, name: person.name } as Parameters<typeof staffCohortIds>[0];
    const allowed = await staffCohortIds(user);
    const cohorts = await Cohort.find({ institutionId: person.institutionId, status: "ACTIVE", ...(allowed ? { _id: { $in: allowed } } : {}) }).select("name").limit(8).lean();
    if (!cohorts.length) continue;
    const lines: string[] = [];
    for (const cohort of cohorts) {
      const insight = await cohortInsights(String(person.institutionId), String(cohort._id), now.getTime());
      if (!insight.students.length) continue;
      const names = (list: { name: string }[]) => list.slice(0, 5).map(s => s.name).join(", ") + (list.length > 5 ? ` and ${list.length - 5} more` : "");
      const falling = insight.students.filter(s => s.behaviour.trend.direction === "down");
      const rising = insight.students.filter(s => s.behaviour.trend.direction === "up");
      lines.push(`${cohort.name}:`);
      lines.push(insight.attention.length ? `- Needs attention: ${names(insight.attention)}` : "- Everyone is on track");
      if (falling.length) lines.push(`- Activity falling: ${names(falling)}`);
      if (rising.length) lines.push(`- Activity rising: ${names(rising)}`);
    }
    if (!lines.length) continue;
    const waiting = await Submission.countDocuments({ institutionId: person.institutionId, status: { $in: WAITING }, ...(allowed ? { cohortId: { $in: allowed } } : {}) });
    const doubts = (await listDoubts(user, 200)).filter(d => d.open).length;
    if (waiting) lines.push(`${waiting} ${waiting === 1 ? "submission is" : "submissions are"} waiting for review.`);
    if (doubts) lines.push(`${doubts} ${doubts === 1 ? "doubt is" : "doubts are"} waiting for an answer.`);
    await notify([person._id], { type: "DIGEST", title: "Your weekly cohort summary", message: lines.join("\n"), link: "/analytics" });
    sent += 1;
  }
  return sent;
}
