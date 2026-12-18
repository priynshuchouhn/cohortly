import { connectDb } from "./db";
import { Assignment, Attendance, Session, Submission, User } from "./models";
import { getSettings } from "./settings";

const ATTENDED = ["PRESENT", "LATE"];
const WAITING = ["SUBMITTED", "AWAITING_PEER_REVIEW", "AWAITING_INSTRUCTOR_REVIEW", "RESUBMITTED"];

export type LeaderboardRow = { id: string; name: string; rank: number; points: number; verified: number; attended: number };

/** Points come from approved problems; ties share a rank. */
export async function leaderboard(institutionId: string, cohortId: string): Promise<LeaderboardRow[]> {
  await connectDb();
  const scope = { institutionId, cohortId };
  const [students, assignments, approved] = await Promise.all([
    User.find({ ...scope, role: "STUDENT", status: "ACTIVE" }).select("name").lean(),
    Assignment.find(scope).select("problems._id problems.points").lean(),
    Submission.find({ ...scope, status: "APPROVED" }).select("studentId problemId late").lean(),
  ]);
  // Late work keeps its verification but earns fewer points.
  const lateFactor = 1 - (await getSettings(institutionId)).latePenaltyPercent / 100;
  const ids = students.map((s: { _id: unknown }) => s._id);
  const attendance = await Attendance.find({ studentId: { $in: ids }, status: { $in: ATTENDED } }).select("studentId").lean();
  const pointsFor = new Map<string, number>();
  for (const a of assignments) for (const p of a.problems ?? []) pointsFor.set(String(p._id), p.points ?? 0);

  const rows = new Map<string, LeaderboardRow>(students.map((s: { _id: unknown; name: string }) => [String(s._id), { id: String(s._id), name: s.name, rank: 0, points: 0, verified: 0, attended: 0 }]));
  for (const s of approved) {
    const row = rows.get(String(s.studentId));
    if (row) { row.verified += 1; row.points += Math.round((pointsFor.get(String(s.problemId)) ?? 0) * (s.late ? lateFactor : 1)); }
  }
  for (const a of attendance) { const row = rows.get(String(a.studentId)); if (row) row.attended += 1; }

  const sorted = [...rows.values()].sort((a, b) => b.points - a.points || b.verified - a.verified || a.name.localeCompare(b.name));
  sorted.forEach((row, i) => { row.rank = i > 0 && sorted[i - 1].points === row.points ? sorted[i - 1].rank : i + 1; });
  return sorted;
}

export type StudentReport = {
  id: string; name: string; email: string; attended: number; late: number; sessionsHeld: number; attendanceRate: number | null;
  verified: number; points: number; waiting: number; needsChanges: number; atRisk: boolean; reasons: string[];
};

/** Everything the analytics page and the CSV exports need for one cohort. */
export async function cohortReport(institutionId: string, cohortId: string) {
  await connectDb();
  const scope = { institutionId, cohortId };
  const now = new Date();
  const [students, sessions, submissions, assignments, board] = await Promise.all([
    User.find({ ...scope, role: "STUDENT", status: "ACTIVE" }).select("name email enrollmentDate createdAt").sort({ name: 1 }).lean(),
    Session.find({ ...scope, endsAt: { $lt: now }, status: { $ne: "CANCELLED" } }).select("title startsAt").sort({ startsAt: 1 }).lean(),
    Submission.find(scope).select("studentId status assignmentId problemId language late evaluation.marks evaluation.evaluatedAt versions.submittedAt updatedAt").lean(),
    Assignment.find(scope).select("title deadline problems._id problems.title").lean(),
    leaderboard(institutionId, cohortId),
  ]);
  const records = sessions.length ? await Attendance.find({ sessionId: { $in: sessions.map((s: { _id: unknown }) => s._id) } }).select("sessionId studentId status source markedAt").lean() : [];
  const overdue = assignments.some((a: { deadline?: Date }) => a.deadline && new Date(a.deadline) < now);
  const byId = new Map(board.map(r => [r.id, r]));

  const studentRows: StudentReport[] = students.map((s: { _id: unknown; name: string; email: string; enrollmentDate?: Date; createdAt?: Date }) => {
    const id = String(s._id);
    const mine = records.filter((r: { studentId: unknown }) => String(r.studentId) === id);
    const attended = mine.filter((r: { status: string }) => ATTENDED.includes(r.status)).length;
    const subs = submissions.filter((x: { studentId: unknown }) => String(x.studentId) === id);
    // Excused absences do not count against a student.
    const excused = mine.filter((r: { status: string }) => r.status === "EXCUSED").length;
    // Sessions held before the student joined are left out of their attendance.
    const joined = new Date(s.enrollmentDate ?? s.createdAt ?? 0).getTime();
    const held = sessions.filter((x: { startsAt: Date }) => new Date(x.startsAt).getTime() >= joined).length;
    const counted = held - excused;
    const rate = counted > 0 ? attended / counted : null;
    const verified = byId.get(id)?.verified ?? 0;
    const reasons: string[] = [];
    if (rate !== null && rate < 0.6) reasons.push("attendance below 60%");
    if (overdue && verified === 0) reasons.push("no verified solutions after a deadline");
    return {
      id, name: s.name, email: s.email, attended, late: mine.filter((r: { status: string }) => r.status === "LATE").length, sessionsHeld: held, attendanceRate: rate,
      verified, points: byId.get(id)?.points ?? 0,
      waiting: subs.filter((x: { status: string }) => WAITING.includes(x.status)).length,
      needsChanges: subs.filter((x: { status: string }) => x.status === "CHANGES_REQUESTED" || x.status === "REJECTED").length,
      atRisk: reasons.length > 0, reasons,
    };
  });

  const sessionRows = sessions.map((s: { _id: unknown; title: string; startsAt: Date }) => {
    const present = records.filter((r: { sessionId: unknown; status: string }) => String(r.sessionId) === String(s._id) && ATTENDED.includes(r.status)).length;
    return { id: String(s._id), title: s.title, startsAt: new Date(s.startsAt).toISOString(), present, expected: students.length, rate: students.length ? Math.round((present / students.length) * 100) : 0 };
  });

  const statusCounts: Record<string, number> = {};
  for (const s of submissions) statusCounts[s.status] = (statusCounts[s.status] ?? 0) + 1;

  return { students: studentRows, sessions: sessionRows, statusCounts, records, submissions, assignments, rawSessions: sessions };
}

/** Side-by-side figures for several cohorts, plus approvals per week for the last eight weeks. */
export async function cohortComparison(institutionId: string, cohorts: { _id: unknown; name: string }[], now = Date.now()) {
  const WEEK = 7 * 86_400_000;
  const weeks = Array.from({ length: 8 }, (_, i) => now - (7 - i) * WEEK);
  const reports = await Promise.all(cohorts.map(async c => ({ cohort: c, report: await cohortReport(institutionId, String(c._id)) })));
  const rows = reports.map(({ cohort, report }) => {
    const rated = report.students.filter(s => s.attendanceRate !== null);
    const total = report.submissions.length;
    const approved = report.statusCounts.APPROVED ?? 0;
    return {
      id: String(cohort._id), name: cohort.name, students: report.students.length, sessions: report.sessions.length,
      attendance: rated.length ? rated.reduce((n, s) => n + s.attendanceRate!, 0) / rated.length : null,
      verifiedPerStudent: report.students.length ? report.students.reduce((n, s) => n + s.verified, 0) / report.students.length : 0,
      approvalRate: total ? approved / total : null,
      waiting: report.students.reduce((n, s) => n + s.waiting, 0),
      atRisk: report.students.filter(s => s.atRisk).length,
    };
  });
  // One point per week, with one value per cohort keyed by its name.
  const trend = weeks.map(end => {
    const point: Record<string, string | number> = { week: new Date(end).toISOString().slice(5, 10) };
    for (const { cohort, report } of reports) {
      point[cohort.name] = report.submissions.filter((s: { status: string; evaluation?: { evaluatedAt?: Date } }) => {
        const at = s.evaluation?.evaluatedAt ? new Date(s.evaluation.evaluatedAt).getTime() : 0;
        return s.status === "APPROVED" && at > end - WEEK && at <= end;
      }).length;
    }
    return point;
  });
  return { rows, trend };
}

/* -------------------------------------------------------------------- CSV */

function cell(value: unknown) {
  let text = value === null || value === undefined ? "" : String(value);
  // Spreadsheet apps run cells that start with these characters as formulas.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
export const toCsv = (header: string[], rows: unknown[][]) => [header, ...rows].map(r => r.map(cell).join(",")).join("\r\n") + "\r\n";

export type ExportType = "students" | "attendance" | "submissions";

export async function exportCsv(institutionId: string, cohortId: string, type: ExportType) {
  const report = await cohortReport(institutionId, cohortId);
  const names = new Map(report.students.map(s => [s.id, s]));
  if (type === "students") {
    return toCsv(
      ["Name", "Email", "Sessions attended", "Late", "Sessions held", "Attendance %", "Verified solutions", "Points", "Awaiting review", "Needs changes", "At risk", "Reasons"],
      report.students.map(s => [s.name, s.email, s.attended, s.late, s.sessionsHeld, s.attendanceRate === null ? "" : Math.round(s.attendanceRate * 100), s.verified, s.points, s.waiting, s.needsChanges, s.atRisk ? "yes" : "no", s.reasons.join("; ")])
    );
  }
  if (type === "attendance") {
    const titles = new Map(report.rawSessions.map((s: { _id: unknown; title: string; startsAt: Date }) => [String(s._id), s]));
    return toCsv(
      ["Session", "Session start (UTC)", "Student", "Email", "Status", "Source", "Marked at (UTC)"],
      report.records.filter((r: { studentId: unknown }) => names.has(String(r.studentId))).map((r: { sessionId: unknown; studentId: unknown; status: string; source: string; markedAt: Date }) => {
        const session = titles.get(String(r.sessionId)) as { title: string; startsAt: Date } | undefined;
        const student = names.get(String(r.studentId))!;
        return [session?.title, session ? new Date(session.startsAt).toISOString() : "", student.name, student.email, r.status, r.source, r.markedAt ? new Date(r.markedAt).toISOString() : ""];
      })
    );
  }
  const problems = new Map<string, { assignment: string; problem: string }>();
  for (const a of report.assignments) for (const p of a.problems ?? []) problems.set(String(p._id), { assignment: a.title, problem: p.title });
  return toCsv(
    ["Student", "Email", "Assignment", "Problem", "Language", "Status", "Marks", "Versions", "Last updated (UTC)"],
    report.submissions.filter((s: { studentId: unknown }) => names.has(String(s.studentId))).map((s: { studentId: unknown; problemId: unknown; language: string; status: string; evaluation?: { marks?: number }; versions?: unknown[]; updatedAt: Date }) => {
      const student = names.get(String(s.studentId))!;
      const p = problems.get(String(s.problemId));
      return [student.name, student.email, p?.assignment, p?.problem, s.language, s.status, s.evaluation?.marks ?? "", s.versions?.length ?? 0, new Date(s.updatedAt).toISOString()];
    })
  );
}
