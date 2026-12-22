/**
 * Route and permission tests. They call the real route handlers against a separate
 * MongoDB database (see tests/helpers.ts), so they need MongoDB running: `docker compose up -d`.
 */
import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CODE, call, hours, resetDatabase, seedWorld, pointAtTestDatabase } from "./helpers";

pointAtTestDatabase();

type World = Awaited<ReturnType<typeof seedWorld>>;
let w: World;
const id = (doc: { _id: unknown }) => String(doc._id);
const problem = (assignment: { problems: { _id: unknown }[] }, index = 0) => String(assignment.problems[index]._id);

beforeAll(async () => {
  await resetDatabase();
  w = await seedWorld();
});
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

describe("authentication", () => {
  it("rejects requests without a session", async () => {
    const routes = [
      (await import("@/app/api/people/route")).GET, (await import("@/app/api/submissions/route")).GET, (await import("@/app/api/sessions/route")).GET,
      (await import("@/app/api/institution/route")).GET, (await import("@/app/api/audit/route")).GET, (await import("@/app/api/discussions/route")).GET,
      (await import("@/app/api/notifications/route")).GET, (await import("@/app/api/calendar/route")).POST, (await import("@/app/api/push/route")).POST,
    ];
    for (const handler of routes) expect((await call(handler as never)).status).toBe(401);
  });
  it("rejects a forged session", async () => {
    const { GET } = await import("@/app/api/people/route");
    expect((await call(GET, { as: "not.a.token" })).status).toBe(401);
  });
  it("blocks accounts that still have a temporary password", async () => {
    const { GET } = await import("@/app/api/submissions/route");
    expect((await call(GET, { as: w.tokens.fresh })).status).toBe(403);
  });
  it("locks out a deactivated account at once", async () => {
    const { User } = await import("@/lib/models");
    const { GET } = await import("@/app/api/sessions/route");
    await User.updateOne({ _id: w.ids.lee }, { status: "INACTIVE" });
    expect((await call(GET, { as: w.tokens.lee })).status).toBe(401);
    await User.updateOne({ _id: w.ids.lee }, { status: "ACTIVE" });
    expect((await call(GET, { as: w.tokens.lee })).status).toBe(200);
  });
});

describe("role permissions", () => {
  it("keeps staff-only actions from students", async () => {
    const student = w.tokens.sam;
    const attempts = [
      call((await import("@/app/api/people/route")).POST, { as: student, body: { name: "X Y", email: "x@y.dev", role: "STUDENT" } }),
      call((await import("@/app/api/people/import/route")).POST, { as: student, body: { rows: [{ name: "X Y", email: "x@y.dev" }] } }),
      call((await import("@/app/api/institution/route")).PATCH, { as: student, body: { lateSubmissionDays: 5 }, method: "PATCH" }),
      call((await import("@/app/api/audit/route")).GET, { as: student }),
      call((await import("@/app/api/sessions/route")).POST, { as: student, body: {} }),
      call((await import("@/app/api/assignments/route")).POST, { as: student, body: {} }),
      call((await import("@/app/api/modules/route")).POST, { as: student, body: {} }),
      call((await import("@/app/api/assignments/[id]/extensions/route")).POST, { as: student, id: id(w.assignment), body: { studentId: w.ids.sam, deadline: hours(99) } }),
      call((await import("@/app/api/attendance/manual/route")).POST, { as: student, body: { sessionId: id(w.past), studentId: w.ids.sam, status: "PRESENT" } }),
      call((await import("@/app/api/export/route")).GET, { as: student, query: { cohort: id(w.alpha), type: "students" } }),
    ];
    for (const res of await Promise.all(attempts)) expect(res.status).toBe(403);
  });
  it("keeps admin-only actions from instructors", async () => {
    const teacher = w.tokens.teacher;
    const attempts = [
      call((await import("@/app/api/institution/route")).PATCH, { as: teacher, body: { lateSubmissionDays: 5 }, method: "PATCH" }),
      call((await import("@/app/api/audit/route")).GET, { as: teacher }),
      call((await import("@/app/api/people/import/route")).POST, { as: teacher, body: { rows: [{ name: "X Y", email: "x@y.dev" }] } }),
      call((await import("@/app/api/people/[id]/route")).PATCH, { as: teacher, id: w.ids.sam, body: { name: "Changed" }, method: "PATCH" }),
    ];
    for (const res of await Promise.all(attempts)) expect(res.status).toBe(403);
  });
  it("lets only students mark their own attendance or ask to be excused", async () => {
    expect((await call((await import("@/app/api/absences/route")).POST, { as: w.tokens.teacher, body: { sessionId: id(w.upcoming), reason: "Away that day" } })).status).toBe(403);
    expect((await call((await import("@/app/api/attendance/mark/route")).POST, { as: w.tokens.teacher, body: { token: "x".repeat(40) } })).status).toBe(403);
  });
});

describe("curriculum", () => {
  it("can be built by instructors and admins, not students", async () => {
    const { POST } = await import("@/app/api/modules/route");
    const { PATCH } = await import("@/app/api/modules/[id]/route");
    const body = { name: "Graphs", order: 2, minimumVerified: 2 };
    expect((await call(POST, { as: w.tokens.sam, body })).status).toBe(403);
    const made = await call(POST, { as: w.tokens.teacher, body });
    expect(made.status).toBe(201);
    expect((await call(POST, { as: w.tokens.admin, body: { ...body, name: "Clash" } })).status).toBe(409);
    expect((await call(PATCH, { as: w.tokens.teacher, id: made.data._id, method: "PATCH", body: { name: "Graph traversal" } })).data.name).toBe("Graph traversal");
    expect((await call(PATCH, { as: w.tokens.sam, id: made.data._id, method: "PATCH", body: { name: "Mine" } })).status).toBe(403);
    expect((await call(PATCH, { as: w.tokens.outsider, id: made.data._id, method: "PATCH", body: { name: "Theirs" } })).status).toBe(404);
  });
});

describe("data scoping", () => {
  it("shows each role only their own people", async () => {
    const { GET } = await import("@/app/api/people/route");
    const names = async (as: string) => ((await call(GET, { as })).data as { name: string }[]).map(p => p.name);
    expect(await names(w.tokens.sam)).toEqual(["Sam Student"]);
    const teacher = await names(w.tokens.teacher);
    expect(teacher).toContain("Lee Student");
    expect(teacher).not.toContain("Bea Student");
    const admin = await names(w.tokens.admin);
    expect(admin).toContain("Bea Student");
    expect(admin).not.toContain("Olga Outsider");
    expect(await names(w.tokens.outsider)).toEqual(["Olga Outsider"]);
  });
  it("never returns password hashes or private tokens", async () => {
    const { GET } = await import("@/app/api/people/route");
    const people = (await call(GET, { as: w.tokens.admin })).data as Record<string, unknown>[];
    for (const p of people) { expect(p).not.toHaveProperty("passwordHash"); expect(p).not.toHaveProperty("calendarToken"); expect(p).not.toHaveProperty("pushSubscriptions"); }
  });
  it("hides other cohorts' and institutions' records", async () => {
    const { GET: threads, POST: post } = await import("@/app/api/discussions/route");
    const target = { targetType: "ASSIGNMENT", targetId: id(w.betaAssignment) };
    expect((await call(threads, { as: w.tokens.sam, query: target })).status).toBe(404);
    expect((await call(threads, { as: w.tokens.teacher, query: target })).status).toBe(404);
    expect((await call(threads, { as: w.tokens.outsider, query: target })).status).toBe(404);
    expect((await call(post, { as: w.tokens.sam, body: { ...target, body: "Can I see this?" } })).status).toBe(404);
    expect((await call(threads, { as: w.tokens.bea, query: target })).status).toBe(200);
    const { POST: extend } = await import("@/app/api/assignments/[id]/extensions/route");
    expect((await call(extend, { as: w.tokens.teacher, id: id(w.betaAssignment), body: { studentId: w.ids.bea, deadline: hours(99) } })).status).toBe(403);
    expect((await call(extend, { as: w.tokens.outsider, id: id(w.assignment), body: { studentId: w.ids.sam, deadline: hours(99) } })).status).toBe(404);
    const { POST: absent } = await import("@/app/api/absences/route");
    expect((await call(absent, { as: w.tokens.sam, body: { sessionId: id(w.betaSession), reason: "Not my cohort" } })).status).toBe(404);
  });
});

describe("institution settings", () => {
  it("applies defaults, saves changes and records them", async () => {
    const { GET, PATCH } = await import("@/app/api/institution/route");
    const before = (await call(GET, { as: w.tokens.sam })).data;
    expect(before).toMatchObject({ lateSubmissionDays: 0, attendanceTokenSeconds: 15, points: { easy: 10, medium: 20, hard: 30 } });
    expect(before.rubric.map((c: { key: string }) => c.key)).toEqual(["correctness", "complexity", "clarity"]);
    expect((await call(PATCH, { as: w.tokens.admin, method: "PATCH", body: { points: { hard: 50 }, lateSubmissionDays: 2, latePenaltyPercent: 50, rubric: ["Correctness: 60", "Style: 40"] } })).status).toBe(200);
    const after = (await call(GET, { as: w.tokens.admin })).data;
    expect(after).toMatchObject({ lateSubmissionDays: 2, latePenaltyPercent: 50, points: { easy: 10, medium: 20, hard: 50 } });
    expect(after.rubric).toEqual([{ key: "correctness", label: "Correctness", max: 60 }, { key: "style", label: "Style", max: 40 }]);
    const { Audit } = await import("@/lib/models");
    expect(await Audit.countDocuments({ action: "settings.update", actorId: w.ids.admin })).toBe(1);
  });
  it("rejects bad values", async () => {
    const { PATCH } = await import("@/app/api/institution/route");
    for (const body of [{ attendanceTokenSeconds: 1 }, { latePenaltyPercent: 150 }, { rubric: ["Same: 10", "same: 20"] }, { rubric: ["No maximum"] }]) {
      expect((await call(PATCH, { as: w.tokens.admin, method: "PATCH", body })).status).toBe(400);
    }
  });
  it("uses the configured points for new problems", async () => {
    const { POST } = await import("@/app/api/assignments/route");
    const res = await call(POST, { as: w.tokens.teacher, body: { cohortId: id(w.alpha), moduleId: id(w.mod), title: "Hard one", problems: [{ title: "LRU Cache", difficulty: "HARD" }] } });
    expect(res.status).toBe(201);
    expect(res.data.problems[0].points).toBe(50);
  });
});

describe("bulk import", () => {
  const rows = [
    { Name: "Ina Import", Email: "INA@test.dev", Cohort: "alpha", LeetCode: "ina_codes" },
    { name: "Ian Import", email: "ian@test.dev", role: "instructor" },
    { name: "Dup One", email: "ina@test.dev" },
    { name: "Bad Email", email: "nope" },
    { name: "Bad Cohort", email: "bc@test.dev", cohort: "NOPE" },
    { name: "Already Here", email: "sam.student@test.dev" },
    { name: "Bad Role", email: "br@test.dev", role: "admin" },
  ];
  it("previews every row without writing anything", async () => {
    const { POST } = await import("@/app/api/people/import/route");
    const { User } = await import("@/lib/models");
    const before = await User.countDocuments();
    const res = await call(POST, { as: w.tokens.admin, body: { rows } });
    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({ committed: false, valid: 2, invalid: 5 });
    expect(res.data.rows.map((r: { error?: string }) => Boolean(r.error))).toEqual([false, false, true, true, true, true, true]);
    expect(res.data.rows[0]).toMatchObject({ row: 2, email: "ina@test.dev", cohort: "Alpha" });
    expect(res.data.rows.some((r: { temporaryPassword?: string }) => r.temporaryPassword)).toBe(false);
    expect(await User.countDocuments()).toBe(before);
  });
  it("creates only the valid rows on commit", async () => {
    const { POST } = await import("@/app/api/people/import/route");
    const { User } = await import("@/lib/models");
    const res = await call(POST, { as: w.tokens.admin, body: { rows, commit: true } });
    expect(res.status).toBe(201);
    expect(res.data.rows.filter((r: { temporaryPassword?: string }) => r.temporaryPassword)).toHaveLength(2);
    const ina = await User.findOne({ email: "ina@test.dev" }).lean();
    expect(ina).toMatchObject({ role: "STUDENT", mustChangePassword: true, leetcodeUsername: "ina_codes", status: "ACTIVE" });
    expect(String(ina.cohortId)).toBe(id(w.alpha));
    expect(String(ina.institutionId)).toBe(w.institutionId);
    expect(await User.exists({ email: "bc@test.dev" })).toBeNull();
    // Running the same file again creates nothing new.
    expect((await call(POST, { as: w.tokens.admin, body: { rows, commit: true } })).data.valid).toBe(0);
  });
  it("rejects empty and oversized files", async () => {
    const { POST } = await import("@/app/api/people/import/route");
    expect((await call(POST, { as: w.tokens.admin, body: { rows: [] } })).status).toBe(400);
    expect((await call(POST, { as: w.tokens.admin, body: { rows: Array.from({ length: 301 }, (_, i) => ({ name: "A B", email: `a${i}@t.dev` })) } })).status).toBe(400);
  });
});

describe("search, filters and paging", () => {
  it("filters and pages people", async () => {
    const { GET } = await import("@/app/api/people/route");
    const search = await call(GET, { as: w.tokens.admin, query: { q: "student", role: "STUDENT", cohort: id(w.alpha) } });
    expect((search.data as { name: string }[]).map(p => p.name).sort()).toEqual(["Lee Student", "New Student", "Sam Student"]);
    expect(search.headers.get("x-total-count")).toBe("3");
    expect((await call(GET, { as: w.tokens.admin, query: { q: ".*" } })).data).toEqual([]);
    const paged = await call(GET, { as: w.tokens.admin, query: { page: "2" } });
    expect(paged.data).toEqual([]);
    expect(Number(paged.headers.get("x-total-count"))).toBeGreaterThan(5);
    // A filter never widens what a role may see.
    expect((await call(GET, { as: w.tokens.teacher, query: { cohort: id(w.beta), role: "STUDENT" } })).data).toEqual([]);
  });
});

describe("late policy, rubric and inline comments", () => {
  let submissionId = "";
  let versionId = "";
  it("accepts late work inside the window and flags it", async () => {
    const { POST } = await import("@/app/api/submissions/route");
    const body = { assignmentId: id(w.overdue), problemId: problem(w.overdue), language: "PYTHON", code: CODE };
    const res = await call(POST, { as: w.tokens.sam, body });
    expect(res.status).toBe(201);
    expect(res.data.late).toBe(true);
    submissionId = res.data._id;
    versionId = res.data.versions[0]._id;
  });
  it("closes again when the window is shut, unless the student has an extension", async () => {
    const { PATCH } = await import("@/app/api/institution/route");
    const { POST } = await import("@/app/api/submissions/route");
    const { POST: extend } = await import("@/app/api/assignments/[id]/extensions/route");
    await call(PATCH, { as: w.tokens.admin, method: "PATCH", body: { lateSubmissionDays: 0 } });
    const body = { assignmentId: id(w.overdue), problemId: problem(w.overdue, 1), language: "PYTHON", code: CODE.replace("seen", "found") };
    expect((await call(POST, { as: w.tokens.lee, body })).status).toBe(409);
    expect((await call(extend, { as: w.tokens.teacher, id: id(w.overdue), body: { studentId: w.ids.bea, deadline: hours(24) } })).status).toBe(400);
    expect((await call(extend, { as: w.tokens.teacher, id: id(w.overdue), body: { studentId: w.ids.lee, deadline: hours(24), reason: "Unwell" } })).status).toBe(200);
    const res = await call(POST, { as: w.tokens.lee, body });
    expect(res.status).toBe(201);
    expect(res.data.late).toBe(false);
    // Removing the extension closes it again.
    expect((await call(extend, { as: w.tokens.teacher, id: id(w.overdue), body: { studentId: w.ids.lee, deadline: null } })).data).toEqual([]);
    expect((await call(POST, { as: w.tokens.lee, body: { ...body, code: CODE + "# v2\n" } })).status).toBe(409);
    await call(PATCH, { as: w.tokens.admin, method: "PATCH", body: { lateSubmissionDays: 2 } });
  });
  it("filters submissions by status, assignment and lateness", async () => {
    const { GET } = await import("@/app/api/submissions/route");
    expect((await call(GET, { as: w.tokens.teacher, query: { late: "1" } })).data).toHaveLength(1);
    expect((await call(GET, { as: w.tokens.teacher, query: { status: "waiting", assignment: id(w.overdue) } })).data).toHaveLength(2);
    expect((await call(GET, { as: w.tokens.teacher, query: { status: "APPROVED" } })).data).toHaveLength(0);
    expect((await call(GET, { as: w.tokens.betaTeacher })).data).toHaveLength(0);
    expect((await call(GET, { as: w.tokens.sam })).data).toHaveLength(1);
  });
  it("lets staff comment on a line, and only on lines that exist", async () => {
    const { POST } = await import("@/app/api/submissions/[id]/comments/route");
    expect((await call(POST, { as: w.tokens.sam, id: submissionId, body: { versionId, line: 2, text: "Mine" } })).status).toBe(403);
    expect((await call(POST, { as: w.tokens.betaTeacher, id: submissionId, body: { versionId, line: 2, text: "Not my cohort" } })).status).toBe(404);
    expect((await call(POST, { as: w.tokens.teacher, id: submissionId, body: { versionId, line: 999, text: "Nowhere" } })).status).toBe(400);
    const res = await call(POST, { as: w.tokens.teacher, id: submissionId, body: { versionId, line: 2, text: "A dict is the right call here." } });
    expect(res.status).toBe(201);
    expect(res.data).toMatchObject({ line: 2, text: "A dict is the right call here." });
  });
  it("scores against the rubric, caps each criterion and applies the late penalty", async () => {
    const { POST } = await import("@/app/api/submissions/[id]/evaluate/route");
    expect((await call(POST, { as: w.tokens.sam, id: submissionId, body: { status: "APPROVED", comments: "Looks good", marks: 100 } })).status).toBe(403);
    expect((await call(POST, { as: w.tokens.betaTeacher, id: submissionId, body: { status: "APPROVED", comments: "Looks good", marks: 100 } })).status).toBe(404);
    expect((await call(POST, { as: w.tokens.teacher, id: submissionId, body: { status: "APPROVED", comments: "Looks good" } })).status).toBe(400);
    const res = await call(POST, { as: w.tokens.teacher, id: submissionId, body: { status: "APPROVED", comments: "Clean and correct.", rubric: { correctness: 999, style: 20 } } });
    expect(res.status).toBe(200);
    expect(res.data.evaluation.marks).toBe(80);
    expect(res.data.evaluation.rubric).toEqual([expect.objectContaining({ key: "correctness", score: 60, max: 60 }), expect.objectContaining({ key: "style", score: 20, max: 40 })]);
    expect((await call(POST, { as: w.tokens.teacher, id: submissionId, body: { status: "REJECTED", comments: "Changed my mind", marks: 0 } })).status).toBe(409);
    const { leaderboard } = await import("@/lib/reports");
    const sam = (await leaderboard(w.institutionId, id(w.alpha))).find(r => r.id === w.ids.sam);
    expect(sam).toMatchObject({ verified: 1, points: 5 }); // 10 points, halved for late work
  });
  it("reopens an evaluated submission and keeps the earlier decision", async () => {
    const { POST: reopen } = await import("@/app/api/submissions/[id]/reopen/route");
    expect((await call(reopen, { as: w.tokens.sam, id: submissionId, body: {} })).status).toBe(403);
    const res = await call(reopen, { as: w.tokens.teacher, id: submissionId, body: {} });
    expect(res.status).toBe(200);
    expect(res.data.status).toBe("AWAITING_INSTRUCTOR_REVIEW");
    expect(res.data.versions[0].evaluation.marks).toBe(80);
    expect((await call(reopen, { as: w.tokens.teacher, id: submissionId, body: {} })).status).toBe(404);
  });
});

describe("audit log", () => {
  it("records sensitive actions with who did them", async () => {
    const { PATCH: editPerson } = await import("@/app/api/people/[id]/route");
    const { POST: manual } = await import("@/app/api/attendance/manual/route");
    // Resetting a password also signs that person out, so use the account no later test signs in with.
    await call(editPerson, { as: w.tokens.admin, id: w.ids.fresh, method: "PATCH", body: { resetPassword: true } });
    await call(manual, { as: w.tokens.teacher, body: { sessionId: id(w.past), studentId: w.ids.sam, status: "LATE", reason: "Train delay" } });
    const { GET } = await import("@/app/api/audit/route");
    const all = await call(GET, { as: w.tokens.admin });
    const actions = (all.data.items as { action: string }[]).map(e => e.action);
    for (const action of ["person.reset-password", "attendance.override", "submission.evaluate", "submission.reopen", "extension.grant", "extension.remove", "person.import", "settings.update"]) expect(actions).toContain(action);
    const attendance = await call(GET, { as: w.tokens.admin, query: { action: "attendance" } });
    expect(attendance.data.items).toHaveLength(1);
    expect(attendance.data.items[0]).toMatchObject({ actorName: "Tara Teacher" });
    expect(attendance.data.items[0].summary).toContain("Train delay");
    expect((await call(GET, { as: w.tokens.admin, query: { q: "Tara" } })).data.total).toBeGreaterThan(2);
    // Another institution sees none of it.
    expect((await call(GET, { as: w.tokens.outsider })).data.total).toBe(0);
  });
});

describe("discussions", () => {
  let question = "";
  it("lets the cohort ask and answer", async () => {
    const { GET, POST } = await import("@/app/api/discussions/route");
    const target = { targetType: "ASSIGNMENT", targetId: id(w.assignment) };
    const asked = await call(POST, { as: w.tokens.sam, body: { ...target, body: "Is O(n log n) acceptable?" } });
    expect(asked.status).toBe(201);
    question = asked.data._id;
    expect((await call(POST, { as: w.tokens.teacher, body: { ...target, parentId: question, body: "Yes, but try for O(n)." } })).status).toBe(201);
    expect((await call(POST, { as: w.tokens.lee, body: { targetType: "SESSION", targetId: id(w.upcoming), parentId: question, body: "Wrong thread" } })).status).toBe(400);
    expect((await call(POST, { as: w.tokens.lee, body: { ...target, body: "x" } })).status).toBe(400);
    const threads = (await call(GET, { as: w.tokens.lee, query: target })).data;
    expect(threads).toHaveLength(1);
    expect(threads[0]).toMatchObject({ author: "Sam Student", staff: false, mine: false });
    expect(threads[0].replies[0]).toMatchObject({ author: "Tara Teacher", staff: true });
    const { Notification } = await import("@/lib/models");
    expect(await Notification.countDocuments({ userId: w.ids.teacher, type: "DISCUSSION" })).toBe(1);
    expect(await Notification.countDocuments({ userId: w.ids.sam, type: "DISCUSSION" })).toBe(1);
  });
  it("lets authors and staff remove posts, but not classmates", async () => {
    const { DELETE } = await import("@/app/api/discussions/[id]/route");
    const { Post } = await import("@/lib/models");
    expect((await call(DELETE, { as: w.tokens.lee, id: question, method: "DELETE" })).status).toBe(403);
    expect((await call(DELETE, { as: w.tokens.betaTeacher, id: question, method: "DELETE" })).status).toBe(403);
    expect((await call(DELETE, { as: w.tokens.outsider, id: question, method: "DELETE" })).status).toBe(404);
    expect((await call(DELETE, { as: w.tokens.teacher, id: question, method: "DELETE" })).status).toBe(200);
    expect(await Post.countDocuments()).toBe(0); // replies go with the question
  });
});

describe("absence requests", () => {
  it("must be made before the session and are decided by its instructor", async () => {
    const { POST } = await import("@/app/api/absences/route");
    const { PATCH } = await import("@/app/api/absences/[id]/route");
    const { Attendance } = await import("@/lib/models");
    expect((await call(POST, { as: w.tokens.sam, body: { sessionId: id(w.past), reason: "Too late to ask" } })).status).toBe(409);
    expect((await call(POST, { as: w.tokens.sam, body: { sessionId: id(w.upcoming), reason: "no" } })).status).toBe(400);
    const asked = await call(POST, { as: w.tokens.sam, body: { sessionId: id(w.upcoming), reason: "Medical appointment" } });
    expect(asked.status).toBe(201);
    expect((await call(PATCH, { as: w.tokens.lee, id: asked.data._id, method: "PATCH", body: { status: "APPROVED" } })).status).toBe(403);
    expect((await call(PATCH, { as: w.tokens.betaTeacher, id: asked.data._id, method: "PATCH", body: { status: "APPROVED" } })).status).toBe(404);
    expect((await call(PATCH, { as: w.tokens.teacher, id: asked.data._id, method: "PATCH", body: { status: "APPROVED" } })).status).toBe(200);
    expect(await Attendance.findOne({ sessionId: w.upcoming._id, studentId: w.ids.sam }).lean()).toMatchObject({ status: "EXCUSED", source: "MANUAL" });
    // Declining afterwards withdraws the excused mark.
    expect((await call(PATCH, { as: w.tokens.teacher, id: asked.data._id, method: "PATCH", body: { status: "DECLINED" } })).status).toBe(200);
    expect(await Attendance.findOne({ sessionId: w.upcoming._id, studentId: w.ids.sam })).toBeNull();
  });
  it("does not count excused sessions against attendance", async () => {
    const { Attendance } = await import("@/lib/models");
    const { studentProgress } = await import("@/lib/engage");
    await Attendance.findOneAndUpdate({ sessionId: w.past._id, studentId: w.ids.lee }, { status: "EXCUSED", source: "MANUAL", markedAt: new Date() }, { upsert: true });
    const lee = await studentProgress(w.institutionId, w.ids.lee);
    expect(lee!.summary).toMatchObject({ sessionsHeld: 0, attendanceRate: null });
    const sam = await studentProgress(w.institutionId, w.ids.sam);
    expect(sam!.summary).toMatchObject({ attended: 1, sessionsHeld: 1, attendanceRate: 1 }); // marked late above
    expect(sam!.attendance[0]).toMatchObject({ title: "Past class", status: "LATE" });
    expect(await studentProgress(w.institutionId, w.ids.outsider)).toBeNull();
  });
});

describe("recurring sessions", () => {
  it("creates a whole series in one request", async () => {
    const { POST } = await import("@/app/api/sessions/route");
    const { Session } = await import("@/lib/models");
    // The next Tuesday at least a week away, repeating on Tuesdays and Thursdays.
    const startsAt = hours(24 * 7);
    while (startsAt.getUTCDay() !== 2) startsAt.setUTCDate(startsAt.getUTCDate() + 1);
    const body = { cohortId: id(w.alpha), instructorId: w.ids.teacher, title: "Weekly practice", startsAt, endsAt: new Date(startsAt.getTime() + 5_400_000), repeat: { weeks: 12, weekdays: [2, 4] } };
    const res = await call(POST, { as: w.tokens.teacher, body });
    expect(res.status).toBe(201);
    expect(res.data.created).toBe(24);
    const saved = await Session.find({ title: "Weekly practice" }).sort({ startsAt: 1 }).lean();
    expect(saved).toHaveLength(24);
    expect(saved.every((s: { startsAt: Date; endsAt: Date }) => s.endsAt.getTime() - s.startsAt.getTime() === 5_400_000)).toBe(true);
    const single = await call(POST, { as: w.tokens.teacher, body: { ...body, title: "One-off", repeat: undefined } });
    expect(single.status).toBe(201);
    expect(single.data.title).toBe("One-off");
  });
  it("keeps the existing rules", async () => {
    const { POST } = await import("@/app/api/sessions/route");
    const startsAt = hours(48);
    const body = { cohortId: id(w.beta), instructorId: w.ids.teacher, title: "Not my cohort", startsAt, endsAt: new Date(startsAt.getTime() + 3_600_000), repeat: { weeks: 4 } };
    expect((await call(POST, { as: w.tokens.teacher, body })).status).toBe(403);
    expect((await call(POST, { as: w.tokens.teacher, body: { ...body, cohortId: id(w.alpha), repeat: { weeks: 99 } } })).status).toBe(400);
  });
});

describe("calendar feed", () => {
  it("serves a private feed and revokes the old link when a new one is made", async () => {
    const { POST } = await import("@/app/api/calendar/route");
    const { GET } = await import("@/app/api/calendar/[token]/route");
    const feed = (token: string) => call(GET as never, { params: { token } });
    const first = (await call(POST, { as: w.tokens.sam, body: {} })).data.url as string;
    const token = first.split("/").pop()!;
    const res = await feed(`${token}.ics`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/calendar");
    expect(res.data).toContain("SUMMARY:Upcoming class");
    expect(res.data).toContain("SUMMARY:Due: Array basics");
    expect(res.data).not.toContain("Beta class");
    expect((await feed("x".repeat(43))).status).toBe(404);
    expect((await feed("../../etc")).status).toBe(404);
    await call(POST, { as: w.tokens.sam, body: {} });
    expect((await feed(token)).status).toBe(404);
  });
});

describe("reminders", () => {
  it("sends each reminder once", async () => {
    const { sendReminders } = await import("@/lib/reminders");
    const { Notification, Session, Submission } = await import("@/lib/models");
    await Session.create({ institutionId: w.institutionId, cohortId: w.alpha._id, instructorId: w.ids.teacher, title: "Starting soon", startsAt: hours(0.5), endsAt: hours(2), status: "SCHEDULED" });
    await Submission.collection.updateMany({}, { $set: { updatedAt: hours(-24 * 10) } });
    const { PATCH } = await import("@/app/api/institution/route");
    await call(PATCH, { as: w.tokens.admin, method: "PATCH", body: { reminderHours: 72 } });
    expect(await sendReminders()).toBeGreaterThan(0);
    const titles = (await Notification.find({ type: "REMINDER" }).lean()).map((n: { title: string }) => n.title);
    expect(titles.filter((t: string) => t === "Due soon: Array basics").length).toBeGreaterThanOrEqual(3); // each student in the cohort with work left
    expect(titles).toContain("Starting soon: Starting soon");
    expect(titles.some((t: string) => /waited over 3 days/.test(t))).toBe(true);
    expect(await Notification.countDocuments({ type: "REMINDER", userId: w.ids.bea, title: /Array basics/ })).toBe(0);
    expect(await sendReminders()).toBe(0);
  });
});

describe("push notifications", () => {
  it("reports clearly when the server has no keys", async () => {
    const { POST, DELETE } = await import("@/app/api/push/route");
    const subscription = { endpoint: "https://push.example.com/abc", keys: { p256dh: "p".repeat(60), auth: "a".repeat(20) } };
    expect((await call(POST, { as: w.tokens.sam, body: subscription })).status).toBe(503);
    expect((await call(DELETE, { as: w.tokens.sam, method: "DELETE", body: { endpoint: subscription.endpoint } })).status).toBe(200);
  });
});

describe("scheduled jobs endpoint", () => {
  it("keeps both jobs closed unless a secret is configured", async () => {
    const maintenance = await import("@/app/api/cron/maintenance/route");
    const leetcode = await import("@/app/api/cron/leetcode/route");
    expect((await call(maintenance.POST as never, { body: {} })).status).toBe(503);
    expect((await call(leetcode.POST as never, { body: {} })).status).toBe(503);
  });
});

describe("daily problem", () => {
  it("lets staff, and only staff of the institution, manage the pool", async () => {
    const pool = await import("@/app/api/practice/route");
    const item = await import("@/app/api/practice/[id]/route");
    const body = { title: "Valid Parentheses", url: "https://leetcode.com/problems/valid-parentheses/", difficulty: "EASY" };
    expect((await call(pool.POST, { as: w.tokens.sam, body })).status).toBe(403);
    expect((await call(pool.GET, { as: w.tokens.sam })).status).toBe(403);
    expect((await call(pool.POST, { as: w.tokens.teacher, body: { ...body, url: "javascript:alert(1)" } })).status).toBe(400);
    const made = await call(pool.POST, { as: w.tokens.teacher, body });
    expect(made.status).toBe(201);
    expect((await call(pool.GET, { as: w.tokens.outsider })).data).toEqual([]);
    expect((await call(item.DELETE, { as: w.tokens.outsider, id: made.data._id })).status).toBe(404);
    expect((await call(pool.GET, { as: w.tokens.admin })).data).toHaveLength(1);
  });
  it("lets a student mark today's problem solved once", async () => {
    const { GET, POST } = await import("@/app/api/daily/route");
    const before = await call(GET, { as: w.tokens.sam });
    expect(before.data).toMatchObject({ title: "Valid Parentheses", solved: false, solvedBy: 0 });
    expect((await call(POST, { as: w.tokens.teacher, body: {} })).status).toBe(403);
    const solved = await call(POST, { as: w.tokens.sam, body: {} });
    expect(solved.status).toBe(201);
    expect(solved.data).toMatchObject({ solved: true, solvedBy: 1 });
    expect((await call(POST, { as: w.tokens.sam, body: {} })).status).toBe(409);
    // Classmates see the count; another cohort has its own.
    expect((await call(GET, { as: w.tokens.lee })).data).toMatchObject({ solved: false, solvedBy: 1 });
    expect((await call(GET, { as: w.tokens.bea })).data.solvedBy).toBe(0);
  });
  it("counts the daily solve toward XP and the streak", async () => {
    const { studentProgress } = await import("@/lib/engage");
    const progress = await studentProgress(w.institutionId, w.ids.sam);
    expect(progress!.summary.dailySolves).toBe(1);
    expect(progress!.summary.streak).toBeGreaterThanOrEqual(1);
    expect(progress!.summary.xp).toBeGreaterThanOrEqual(15);
    expect(progress!.summary.level.number).toBeGreaterThanOrEqual(1);
  });
  it("answers with nothing when the pool is empty", async () => {
    const { Practice } = await import("@/lib/models");
    await Practice.deleteMany({});
    const { GET, POST } = await import("@/app/api/daily/route");
    expect((await call(GET, { as: w.tokens.lee })).data).toBeNull();
    expect((await call(POST, { as: w.tokens.lee, body: {} })).status).toBe(404);
  });
});

describe("student insights", () => {
  it("builds risk, mastery and rubric figures for a cohort from real records", async () => {
    const { Attendance, Submission } = await import("@/lib/models");
    const { cohortInsights } = await import("@/lib/insights");
    await Submission.deleteMany({ studentId: w.ids.lee });
    await Attendance.deleteMany({ studentId: w.ids.lee });
    await Submission.create({
      institutionId: w.institutionId, cohortId: w.alpha._id, assignmentId: w.overdue._id, problemId: w.overdue.problems[0]._id, studentId: w.ids.bea, language: "PYTHON", status: "APPROVED",
      versions: [{ code: CODE }], evaluation: { marks: 60, rubric: [{ key: "correctness", label: "Correctness", score: 45, max: 50 }, { key: "complexity", label: "Complexity", score: 5, max: 25 }] },
    });
    const insights = await cohortInsights(w.institutionId, id(w.alpha));
    const lee = insights.students.find(s => s.id === w.ids.lee)!;
    // The overdue assignment has two problems and Lee submitted neither, and missed the one past class.
    expect(lee.facts).toMatchObject({ dueProblems: 2, missedProblems: 2, daysInactive: null, sessions: [false] });
    expect(lee.risk.level).toBe("high");
    expect(lee.risk.reasons).toContain("2 of 2 due problems not submitted");
    expect(insights.attention[0].risk.score).toBeGreaterThanOrEqual(insights.attention.at(-1)!.risk.score);
    const arrays = insights.modules.findIndex(m => m.id === id(w.mod));
    expect(lee.mastery[arrays]).toMatchObject({ attempted: 0, approved: 0, level: "none" });
    expect(lee.mastery[arrays].assigned).toBeGreaterThanOrEqual(4);
    // A student from another cohort never leaks in, even with a submission filed under this one.
    expect(insights.students.some(s => s.id === w.ids.bea)).toBe(false);
    expect(insights.cohortRubric.complexity).toBeUndefined();
    await Submission.deleteMany({ studentId: w.ids.bea, cohortId: w.alpha._id });
  });
});

describe("module materials", () => {
  const video = { type: "VIDEO", title: "Two pointers explained", url: "https://youtu.be/dQw4w9WgXcQ" };
  it("lets staff add notes, videos and practice questions, and nobody else", async () => {
    const { POST } = await import("@/app/api/modules/[id]/materials/route");
    const mod = id(w.mod);
    expect((await call(POST, { as: w.tokens.sam, id: mod, body: video })).status).toBe(403);
    expect((await call(POST, { as: w.tokens.outsider, id: mod, body: video })).status).toBe(404);
    expect((await call(POST, { as: w.tokens.teacher, id: mod, body: { ...video, url: "https://vimeo.com/1" } })).status).toBe(400);
    expect((await call(POST, { as: w.tokens.teacher, id: mod, body: { type: "NOTE", title: "No source" } })).status).toBe(400);
    const added = await call(POST, { as: w.tokens.teacher, id: mod, body: video });
    expect(added.status).toBe(201);
    expect(added.data.videos[0]).toMatchObject({ title: "Two pointers explained", youtubeId: "dQw4w9WgXcQ" });
    expect((await call(POST, { as: w.tokens.teacher, id: mod, body: video })).status).toBe(409);
    expect((await call(POST, { as: w.tokens.admin, id: mod, body: { type: "NOTE", title: "Reading list", url: "https://example.com/notes" } })).data.notes).toHaveLength(1);
    const practice = await call(POST, { as: w.tokens.teacher, id: mod, body: { type: "PRACTICE", title: "Container With Most Water", difficulty: "MEDIUM" } });
    expect(practice.data.practice[0]).toMatchObject({ title: "Container With Most Water", difficulty: "MEDIUM" });
  });
  it("opens an uploaded note to every student in the institution, until it is removed", async () => {
    const { Upload } = await import("@/lib/models");
    const { objectStore } = await import("@/lib/storage");
    const materials = await import("@/app/api/modules/[id]/materials/route");
    const files = await import("@/app/api/files/[id]/route");
    const key = `${w.institutionId}/module-note-test`;
    await objectStore().put(key, Buffer.from("class notes"), "text/plain");
    const upload = await Upload.create({ institutionId: w.institutionId, ownerId: w.ids.teacher, kind: "RESOURCE", key, filename: "notes.txt", contentType: "text/plain", size: 11 });
    // Before it is attached to a module, a student cannot read a staff upload.
    expect((await call(files.GET, { as: w.tokens.bea, id: id(upload) })).status).toBe(404);
    const added = await call(materials.POST, { as: w.tokens.teacher, id: id(w.mod), body: { type: "NOTE", title: "Class notes", uploadId: id(upload) } });
    const note = added.data.notes.find((n: { title: string }) => n.title === "Class notes");
    expect(note).toMatchObject({ kind: "FILE", url: `/api/files/${id(upload)}` });
    // Modules belong to the institution, so students of any cohort and other staff can open the file; outsiders cannot.
    for (const who of [w.tokens.sam, w.tokens.bea, w.tokens.betaTeacher]) expect((await call(files.GET, { as: who, id: id(upload) })).status).toBe(200);
    expect((await call(files.GET, { as: w.tokens.outsider, id: id(upload) })).status).toBe(404);
    const removed = await call(materials.DELETE, { as: w.tokens.teacher, id: id(w.mod), query: { type: "NOTE", item: note._id } });
    expect(removed.data.notes.some((n: { title: string }) => n.title === "Class notes")).toBe(false);
    expect((await call(files.GET, { as: w.tokens.bea, id: id(upload) })).status).toBe(404);
    expect((await call(materials.DELETE, { as: w.tokens.sam, id: id(w.mod), query: { type: "NOTE", item: note._id } })).status).toBe(403);
  });
});

describe("module deletion", () => {
  it("removes an unused module with its files and ticks, and refuses one that work is built on", async () => {
    const { Assignment, LearnDone, Module, Upload } = await import("@/lib/models");
    const { objectStore } = await import("@/lib/storage");
    const modules = await import("@/app/api/modules/route");
    const { DELETE } = await import("@/app/api/modules/[id]/route");
    const materials = await import("@/app/api/modules/[id]/materials/route");
    const made = await call(modules.POST, { as: w.tokens.teacher, body: { name: "Throwaway", order: 900, minimumVerified: 1 } });
    const mod = made.data._id as string;
    const key = `${w.institutionId}/module-delete-test`;
    await objectStore().put(key, Buffer.from("notes"), "text/plain");
    const upload = await Upload.create({ institutionId: w.institutionId, ownerId: w.ids.teacher, kind: "RESOURCE", key, filename: "notes.txt", contentType: "text/plain", size: 5 });
    await call(materials.POST, { as: w.tokens.teacher, id: mod, body: { type: "NOTE", title: "File notes", uploadId: id(upload) } });
    await LearnDone.create({ institutionId: w.institutionId, userId: w.ids.sam, moduleId: mod, item: "note:abc" });

    expect((await call(DELETE, { as: w.tokens.sam, id: mod, method: "DELETE" })).status).toBe(403);
    expect((await call(DELETE, { as: w.tokens.outsider, id: mod, method: "DELETE" })).status).toBe(404);
    // While an assignment points at the module it stays, and so does everything in it.
    const work = await Assignment.create({ institutionId: w.institutionId, cohortId: w.alpha._id, moduleId: mod, title: "Blocks deletion" });
    const refused = await call(DELETE, { as: w.tokens.teacher, id: mod, method: "DELETE" });
    expect(refused.status).toBe(409);
    expect(refused.data.error).toContain("1 assignment");
    expect(await Module.exists({ _id: mod })).toBeTruthy();
    await work.deleteOne();

    expect((await call(DELETE, { as: w.tokens.teacher, id: mod, method: "DELETE" })).data).toEqual({ deleted: true });
    expect(await Module.exists({ _id: mod })).toBeNull();
    expect(await Upload.exists({ _id: upload._id })).toBeNull();
    expect(await LearnDone.countDocuments({ moduleId: mod })).toBe(0);
    expect((await call(DELETE, { as: w.tokens.teacher, id: mod, method: "DELETE" })).status).toBe(404);
  });
});

describe("module order", () => {
  it("lets staff reorder a course's modules, reusing the positions already taken", async () => {
    const { Course, Module } = await import("@/lib/models");
    const courses = await import("@/app/api/courses/route");
    const { POST, PATCH } = await import("@/app/api/modules/route");
    const course = (await call(courses.POST, { as: w.tokens.admin, body: { name: "Reordering course" } })).data._id as string;
    const make = async (name: string, order: number) => (await call(POST, { as: w.tokens.teacher, body: { courseId: course, name, order, minimumVerified: 1 } })).data._id as string;
    const [a, b, c] = [await make("First", 1), await make("Second", 2), await make("Third", 5)];
    const names = async () => (await Module.find({ courseId: course }).sort({ order: 1 }).lean()).map((m: { name: string; order: number }) => `${m.order} ${m.name}`);
    const send = (as: string, ids: string[]) => call(PATCH, { as, method: "PATCH", body: { courseId: course, ids } });

    expect((await send(w.tokens.sam, [c, a, b])).status).toBe(403);
    // A list that is not exactly the course's modules is refused and changes nothing.
    expect((await send(w.tokens.teacher, [c, a])).status).toBe(409);
    expect((await send(w.tokens.teacher, [c, a, a])).status).toBe(409);
    expect((await send(w.tokens.teacher, [c, a, id(w.mod)])).status).toBe(409);
    expect(await names()).toEqual(["1 First", "2 Second", "5 Third"]);

    expect((await send(w.tokens.teacher, [c, a, b])).data).toEqual({ moved: 3 });
    expect(await names()).toEqual(["1 Third", "2 First", "5 Second"]);
    expect((await send(w.tokens.admin, [c, b, a])).data).toEqual({ moved: 2 });
    expect(await names()).toEqual(["1 Third", "2 Second", "5 First"]);
    expect((await send(w.tokens.admin, [c, b, a])).data).toEqual({ moved: 0 });
    // Later tests count the workspace's courses and modules, so this course leaves nothing behind.
    await Promise.all([Module.deleteMany({ courseId: course }), Course.deleteOne({ _id: course })]);
  });
});

describe("bulk module removal", () => {
  it("empties or deletes the chosen modules, skipping any that work is built on", async () => {
    const { Assignment, Course, LearnDone, Module } = await import("@/lib/models");
    const courses = await import("@/app/api/courses/route");
    const modules = await import("@/app/api/modules/route");
    const materials = await import("@/app/api/modules/[id]/materials/route");
    const { POST } = await import("@/app/api/modules/bulk/route");
    const course = (await call(courses.POST, { as: w.tokens.admin, body: { name: "Bulk removal course" } })).data._id as string;
    const make = async (name: string, order: number) => {
      const mod = (await call(modules.POST, { as: w.tokens.teacher, body: { courseId: course, name, order, minimumVerified: 1 } })).data._id as string;
      await call(materials.POST, { as: w.tokens.teacher, id: mod, body: { type: "PRACTICE", title: `${name} question`, difficulty: "EASY" } });
      await call(materials.POST, { as: w.tokens.teacher, id: mod, body: { type: "NOTE", title: `${name} notes`, url: "https://example.com/notes" } });
      return mod;
    };
    const [a, b, c] = [await make("Keep", 1), await make("Used", 2), await make("Gone", 3)];
    await LearnDone.create({ institutionId: w.institutionId, userId: w.ids.sam, moduleId: a, item: "note:abc" });
    const work = await Assignment.create({ institutionId: w.institutionId, cohortId: w.alpha._id, moduleId: b, title: "Built on Used" });
    const left = async () => (await Module.find({ courseId: course }).sort({ order: 1 }).lean()).map((m: { name: string; notes: unknown[]; practice: unknown[] }) => `${m.name} ${m.notes.length + m.practice.length}`);

    expect((await call(POST, { as: w.tokens.sam, body: { what: "modules", ids: [a] } })).status).toBe(403);
    expect((await call(POST, { as: w.tokens.teacher, body: { what: "everything", ids: [a] } })).status).toBe(400);
    // Another institution's staff reach none of these modules.
    expect((await call(POST, { as: w.tokens.outsider, body: { what: "modules", ids: [a, b, c] } })).data).toMatchObject({ done: 0 });

    // Drafting and publishing touch only the modules that are not already in that state.
    const status = async () => (await Module.find({ courseId: course }).sort({ order: 1 }).lean()).map((m: { status: string }) => m.status);
    expect((await call(POST, { as: w.tokens.teacher, body: { what: "draft", ids: [a, c] } })).data).toMatchObject({ what: "draft", done: 2 });
    expect(await status()).toEqual(["DRAFT", "PUBLISHED", "DRAFT"]);
    expect((await call(POST, { as: w.tokens.sam, body: { what: "publish", ids: [a] } })).status).toBe(403);
    expect((await call(POST, { as: w.tokens.teacher, body: { what: "publish", ids: [a, b, c] } })).data).toMatchObject({ what: "publish", done: 2 });
    expect(await status()).toEqual(["PUBLISHED", "PUBLISHED", "PUBLISHED"]);

    const emptied = await call(POST, { as: w.tokens.teacher, body: { what: "contents", ids: [a] } });
    expect(emptied.data).toEqual({ what: "contents", done: 1, items: 2, skipped: [] });
    expect(await LearnDone.countDocuments({ moduleId: a })).toBe(0);
    expect(await left()).toEqual(["Keep 0", "Used 2", "Gone 2"]);

    const deleted = await call(POST, { as: w.tokens.teacher, body: { what: "modules", ids: [a, b, c] } });
    expect(deleted.data).toMatchObject({ what: "modules", done: 2, skipped: [{ name: "Used", reason: "used by 1 assignment" }] });
    expect(await left()).toEqual(["Used 2"]);
    await Promise.all([work.deleteOne(), Module.deleteMany({ courseId: course }), Course.deleteOne({ _id: course })]);
  });
});

describe("course deletion", () => {
  it("lets an admin delete a course nobody studies, with its modules and daily problems", async () => {
    const { Cohort, Course, Module, Practice } = await import("@/lib/models");
    const courses = await import("@/app/api/courses/route");
    const { DELETE } = await import("@/app/api/courses/[id]/route");
    const modules = await import("@/app/api/modules/route");
    const first = (await call(courses.GET, { as: w.tokens.admin })).data[0]._id as string;
    // The only course of a workspace stays.
    expect((await call(DELETE, { as: w.tokens.admin, id: first, method: "DELETE" })).status).toBe(400);
    const course = (await call(courses.POST, { as: w.tokens.admin, body: { name: "Short-lived course" } })).data._id as string;
    await call(modules.POST, { as: w.tokens.admin, body: { courseId: course, name: "Only module", order: 1, minimumVerified: 1 } });
    await Practice.create({ institutionId: w.institutionId, courseId: course, title: "Daily one", difficulty: "EASY" });
    const cohort = await Cohort.create({ institutionId: w.institutionId, courseId: course, name: "Studying it", code: "DELC1", startDate: new Date(), endDate: hours(24) });

    expect((await call(DELETE, { as: w.tokens.teacher, id: course, method: "DELETE" })).status).toBe(403);
    expect((await call(DELETE, { as: w.tokens.outsider, id: course, method: "DELETE" })).status).toBe(404);
    const refused = await call(DELETE, { as: w.tokens.admin, id: course, method: "DELETE" });
    expect(refused.status).toBe(409);
    expect(refused.data.error).toContain("Studying it");
    await cohort.deleteOne();

    expect((await call(DELETE, { as: w.tokens.admin, id: course, method: "DELETE" })).data).toEqual({ deleted: true, modules: 1, problems: 1 });
    expect(await Course.exists({ _id: course })).toBeNull();
    expect(await Module.countDocuments({ courseId: course })).toBe(0);
    expect(await Practice.countDocuments({ courseId: course })).toBe(0);
    // The first course and what it holds are untouched.
    expect(await Module.exists({ _id: w.mod._id })).toBeTruthy();
  });
});

describe("session deletion", () => {
  it("removes a session with what was recorded against it, for its own instructor or an admin", async () => {
    const { Attendance, Post, Session, SessionFeedback } = await import("@/lib/models");
    const { DELETE } = await import("@/app/api/sessions/[id]/route");
    const make = async () => {
      const s = await Session.create({ institutionId: w.institutionId, cohortId: w.alpha._id, instructorId: w.ids.teacher, title: "Throwaway class", startsAt: hours(-3), endsAt: hours(-2) });
      await Attendance.create({ sessionId: s._id, studentId: w.ids.sam, status: "PRESENT" });
      await SessionFeedback.create({ institutionId: w.institutionId, cohortId: w.alpha._id, sessionId: s._id, studentId: w.ids.sam, rating: 3 });
      await Post.create({ institutionId: w.institutionId, cohortId: w.alpha._id, targetType: "SESSION", targetId: s._id, authorId: w.ids.sam, body: "A question" });
      return id(s);
    };
    const first = await make();
    expect((await call(DELETE, { as: w.tokens.sam, id: first, method: "DELETE" })).status).toBe(403);
    // Another cohort's instructor and another institution cannot reach it.
    expect((await call(DELETE, { as: w.tokens.betaTeacher, id: first, method: "DELETE" })).status).toBe(404);
    expect((await call(DELETE, { as: w.tokens.outsider, id: first, method: "DELETE" })).status).toBe(404);
    expect((await call(DELETE, { as: w.tokens.teacher, id: first, method: "DELETE" })).data).toEqual({ deleted: true });
    expect(await Session.exists({ _id: first })).toBeNull();
    expect(await Attendance.countDocuments({ sessionId: first })).toBe(0);
    expect(await SessionFeedback.countDocuments({ sessionId: first })).toBe(0);
    expect(await Post.countDocuments({ targetId: first })).toBe(0);
    expect((await call(DELETE, { as: w.tokens.admin, id: await make(), method: "DELETE" })).status).toBe(200);
  });
});

describe("cohort instructors", () => {
  it("shows an instructor assigned on their own account, and unlinks them when the cohort's list leaves them off", async () => {
    const { Cohort, User } = await import("@/lib/models");
    const { withAccountInstructors } = await import("@/lib/services");
    const { PATCH } = await import("@/app/api/cohorts/[id]/route");
    const cohort = await Cohort.create({ institutionId: w.institutionId, name: "Account-taught", code: "ACCT1", startDate: new Date(), endDate: hours(24) });
    const own = await User.create({ institutionId: w.institutionId, name: "Asha Account", email: "asha.account@example.com", passwordHash: "x", role: "INSTRUCTOR", status: "ACTIVE", cohortId: cohort._id });
    const names = async () => {
      const [row] = await withAccountInstructors(w.institutionId, [await Cohort.findById(cohort._id).populate("instructorIds", "name email").lean()]);
      return row.instructorIds.map((i: { name: string }) => i.name);
    };
    // The cohort's own list is empty, yet she teaches it through her account.
    expect(await names()).toEqual(["Asha Account"]);
    // Listing her on the cohort as well does not show her twice.
    await call(PATCH, { as: w.tokens.admin, id: id(cohort), method: "PATCH", body: { instructorIds: [id(own)] } });
    expect(await names()).toEqual(["Asha Account"]);
    // Saving a list without her removes her from the cohort altogether.
    expect((await call(PATCH, { as: w.tokens.admin, id: id(cohort), method: "PATCH", body: { instructorIds: [w.ids.teacher] } })).status).toBe(200);
    expect((await User.findById(own._id).lean()).cohortId).toBeUndefined();
    expect((await names()).length).toBe(1);
    expect(await names()).not.toContain("Asha Account");
    await Promise.all([cohort.deleteOne(), own.deleteOne()]);
  });
});

describe("pdf notes", () => {
  it("serves PDFs so this site can show them in a frame, and keeps other files sandboxed", async () => {
    const { Upload } = await import("@/lib/models");
    const { objectStore } = await import("@/lib/storage");
    const files = await import("@/app/api/files/[id]/route");
    const make = async (name: string, contentType: string, body: string) => {
      const key = `${w.institutionId}/${name}`;
      await objectStore().put(key, Buffer.from(body), contentType);
      return Upload.create({ institutionId: w.institutionId, ownerId: w.ids.teacher, moduleId: w.mod._id, kind: "RESOURCE", key, filename: name, contentType, size: body.length });
    };
    const pdf = await call(files.GET, { as: w.tokens.sam, id: id(await make("notes.pdf", "application/pdf", "%PDF-1.4 test")) });
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get("content-security-policy")).toBe("frame-ancestors 'self'");
    expect(pdf.headers.get("content-disposition")).toContain("inline");
    expect(pdf.headers.get("x-content-type-options")).toBe("nosniff");
    const text = await call(files.GET, { as: w.tokens.sam, id: id(await make("notes.txt", "text/plain", "hello")) });
    expect(text.headers.get("content-security-policy")).toContain("sandbox");
  });
  it("rejects a file that claims to be a PDF but is not", async () => {
    const { POST } = await import("@/app/api/uploads/route");
    const { NextRequest } = await import("next/server");
    const send = async (body: string) => {
      const form = new FormData();
      form.set("kind", "RESOURCE");
      form.set("file", new File([body], "notes.pdf", { type: "application/pdf" }));
      return POST(new NextRequest("http://localhost/api/uploads", { method: "POST", headers: { cookie: `cohortly_session=${w.tokens.teacher}` }, body: form }), {} as never);
    };
    expect((await send("<html><script>alert(1)</script></html>")).status).toBe(415);
    expect((await send("%PDF-1.4\n%real enough")).status).toBe(201);
  });
});

describe("email and password reset", () => {
  const tokenIn = (text: string) => /token=([a-f0-9]{64})/.exec(text)![1];
  it("emails a reset link without revealing which addresses exist", async () => {
    const { outbox } = await import("@/lib/mail");
    const { POST } = await import("@/app/api/auth/forgot/route");
    outbox.length = 0;
    expect((await call(POST as never, { body: { email: "nobody@test.dev" } })).status).toBe(200);
    expect(outbox).toHaveLength(0);
    expect((await call(POST as never, { body: { email: "New.Student@test.dev" } })).status).toBe(200);
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({ to: "new.student@test.dev", subject: "Reset your Cohortly password" });
  });
  it("sets the password once from the link and ends older sessions", async () => {
    const { outbox } = await import("@/lib/mail");
    const { POST } = await import("@/app/api/auth/reset/route");
    const token = tokenIn(outbox[0].text);
    expect((await call(POST as never, { body: { token: "0".repeat(64), password: "a-long-new-password" } })).status).toBe(400);
    expect((await call(POST as never, { body: { token, password: "short" } })).status).toBe(400);
    const done = await call(POST as never, { body: { token, password: "a-long-new-password" } });
    expect(done.status).toBe(200);
    expect(done.headers.get("set-cookie")).toContain("cohortly_session=");
    expect((await call(POST as never, { body: { token, password: "another-long-password" } })).status).toBe(400);
  });
  it("invites new people by email and sends notifications there too, unless turned off", async () => {
    const { outbox } = await import("@/lib/mail");
    const { User } = await import("@/lib/models");
    const people = await import("@/app/api/people/route");
    const account = await import("@/app/api/account/route");
    const { notify } = await import("@/lib/notify");
    outbox.length = 0;
    const made = await call(people.POST, { as: w.tokens.admin, body: { name: "Ivy Invited", email: "invited.person@test.dev", role: "STUDENT", cohortId: id(w.alpha) } });
    expect(made.status).toBe(201);
    expect(outbox[0]).toMatchObject({ to: "invited.person@test.dev" });
    expect(outbox[0].text).toContain("welcome=1");
    const stored = await User.findOne({ email: "invited.person@test.dev" }).select("+resetTokenHash");
    expect(stored.resetTokenHash).toHaveLength(64);
    expect(stored.resetTokenHash).not.toBe(tokenIn(outbox[0].text));
    outbox.length = 0;
    await notify([w.ids.sam, w.ids.lee], { type: "TEST", title: "Feedback is ready", link: "/submissions" });
    expect(outbox.map(e => e.to).sort()).toEqual(["lee.student@test.dev", "sam.student@test.dev"]);
    expect((await call(account.PATCH as never, { as: w.tokens.sam, method: "PATCH", body: { emailNotifications: false } })).status).toBe(200);
    outbox.length = 0;
    await notify([w.ids.sam, w.ids.lee], { type: "TEST", title: "Another" });
    expect(outbox.map(e => e.to)).toEqual(["lee.student@test.dev"]);
  });
});

describe("courses", () => {
  it("gives an existing workspace a first course that holds what it already had", async () => {
    const { Module, Cohort } = await import("@/lib/models");
    const { GET } = await import("@/app/api/courses/route");
    expect((await call(GET, { as: w.tokens.sam })).status).toBe(403);
    const list = await call(GET, { as: w.tokens.teacher });
    expect(list.data).toHaveLength(1);
    expect(String((await Module.findById(w.mod._id).lean()).courseId)).toBe(list.data[0]._id);
    expect(String((await Cohort.findById(w.alpha._id).lean()).courseId)).toBe(list.data[0]._id);
    expect((await call(GET, { as: w.tokens.outsider })).data[0]._id).not.toBe(list.data[0]._id);
  });
  it("keeps each course's curriculum, rubric and practice pool apart", async () => {
    const courses = await import("@/app/api/courses/route");
    const course = await import("@/app/api/courses/[id]/route");
    const modules = await import("@/app/api/modules/route");
    const cohorts = await import("@/app/api/cohorts/[id]/route");
    const assignments = await import("@/app/api/assignments/route");
    const practice = await import("@/app/api/practice/route");
    const daily = await import("@/app/api/daily/route");
    const { eligibility } = await import("@/lib/services");
    const { rubricFor } = await import("@/lib/courses");
    const body = { name: "Web Development", rubric: ["Works as specified: 60", "Design: 40"], levelNames: ["Newcomer", "Markup Maker"] };
    expect((await call(courses.POST, { as: w.tokens.teacher, body })).status).toBe(403);
    expect((await call(courses.POST, { as: w.tokens.admin, body: { ...body, rubric: ["no marks here"] } })).status).toBe(400);
    const web = await call(courses.POST, { as: w.tokens.admin, body });
    expect(web.status).toBe(201);
    expect(web.data.rubric).toMatchObject([{ key: "works-as-specified", label: "Works as specified", max: 60 }, { key: "design", max: 40 }]);
    expect((await call(courses.POST, { as: w.tokens.admin, body })).status).toBe(409);
    expect((await call(course.PATCH, { as: w.tokens.outsider, id: web.data._id, method: "PATCH", body: { name: "Hijacked" } })).status).toBe(404);

    const html = await call(modules.POST, { as: w.tokens.admin, body: { courseId: web.data._id, name: "HTML and CSS", order: 1, minimumVerified: 1 } });
    expect(html.status).toBe(201);
    expect((await call(modules.POST, { as: w.tokens.admin, body: { courseId: id(w.alpha), name: "Nowhere", order: 2, minimumVerified: 1 } })).status).toBe(400);

    // Beta moves to the web course: its students now see only that curriculum, rubric and practice pool.
    expect((await call(cohorts.PATCH, { as: w.tokens.admin, id: id(w.beta), method: "PATCH", body: { courseId: web.data._id } })).status).toBe(200);
    const beaModules = await eligibility(w.ids.bea, w.institutionId);
    expect(beaModules.map((m: { name: string }) => m.name)).toEqual(["HTML and CSS"]);
    expect((await eligibility(w.ids.lee, w.institutionId)).some((m: { name: string }) => m.name === "HTML and CSS")).toBe(false);
    expect((await rubricFor(w.institutionId, w.beta._id)).map(c => c.label)).toEqual(["Works as specified", "Design"]);
    expect((await rubricFor(w.institutionId, w.alpha._id)).some(c => c.label === "Design")).toBe(false);

    // An assignment for a cohort must use a module from that cohort's course.
    const work = { cohortId: id(w.beta), title: "Landing page", deadline: hours(72).toISOString(), problems: [{ title: "Build a landing page", difficulty: "EASY" }] };
    expect((await call(assignments.POST, { as: w.tokens.admin, body: { ...work, moduleId: id(w.mod) } })).status).toBe(400);
    expect((await call(assignments.POST, { as: w.tokens.admin, body: { ...work, moduleId: html.data._id } })).status).toBe(201);

    await call(practice.POST, { as: w.tokens.admin, body: { courseId: web.data._id, title: "Center a div", difficulty: "EASY" } });
    expect((await call(daily.GET, { as: w.tokens.bea })).data).toMatchObject({ title: "Center a div" });
    expect((await call(daily.GET, { as: w.tokens.lee })).data).toBeNull();
  });
});

describe("announcements", () => {
  it("reaches the right cohort, and only staff who teach it can post", async () => {
    const { outbox } = await import("@/lib/mail");
    const { GET, POST } = await import("@/app/api/announcements/route");
    const item = await import("@/app/api/announcements/[id]/route");
    const body = { cohortId: id(w.alpha), title: "No class on Friday", body: "We resume on Monday.", pinned: true };
    expect((await call(POST, { as: w.tokens.sam, body })).status).toBe(403);
    expect((await call(POST, { as: w.tokens.betaTeacher, body })).status).toBe(403);
    expect((await call(POST, { as: w.tokens.teacher, body: { ...body, cohortId: "" } })).status).toBe(403);
    outbox.length = 0;
    const posted = await call(POST, { as: w.tokens.teacher, body });
    expect(posted.status).toBe(201);
    expect(outbox.some(e => e.to === "lee.student@test.dev" && e.subject === "No class on Friday")).toBe(true);
    expect(outbox.some(e => e.to === "bea.student@test.dev")).toBe(false);
    await call(POST, { as: w.tokens.admin, body: { cohortId: "", title: "Campus closed", body: "Holiday tomorrow." } });
    const titles = async (token: string) => (await call(GET, { as: token })).data.map((a: { title: string }) => a.title);
    expect(await titles(w.tokens.lee)).toEqual(["No class on Friday", "Campus closed"]);
    expect(await titles(w.tokens.bea)).toEqual(["Campus closed"]);
    expect(await titles(w.tokens.outsider)).toEqual([]);
    expect((await call(item.DELETE, { as: w.tokens.betaTeacher, id: posted.data._id })).status).toBe(403);
    expect((await call(item.DELETE, { as: w.tokens.teacher, id: posted.data._id })).status).toBe(200);
    expect(await titles(w.tokens.lee)).toEqual(["Campus closed"]);
  });
});

describe("late joiners", () => {
  it("does not hold earlier sessions and deadlines against a student who joined later", async () => {
    const people = await import("@/app/api/people/[id]/route");
    const { cohortInsights } = await import("@/lib/insights");
    const { User } = await import("@/lib/models");
    const before = (await cohortInsights(w.institutionId, id(w.alpha))).students.find(s => s.id === w.ids.lee)!;
    expect(before.facts.dueProblems).toBeGreaterThan(0);
    expect(before.facts.sessions.length).toBeGreaterThan(0);
    expect((await call(people.PATCH, { as: w.tokens.admin, id: w.ids.lee, method: "PATCH", body: { enrollmentDate: new Date().toISOString() } })).status).toBe(200);
    const after = (await cohortInsights(w.institutionId, id(w.alpha))).students.find(s => s.id === w.ids.lee)!;
    expect(after.facts).toMatchObject({ dueProblems: 0, missedProblems: 0, sessions: [] });
    expect(after.risk.level).toBe("ok");
    // Moving a student to another cohort restarts the clock.
    await User.updateOne({ _id: w.ids.sam }, { enrollmentDate: new Date("2020-01-01") });
    await call(people.PATCH, { as: w.tokens.admin, id: w.ids.sam, method: "PATCH", body: { cohortId: id(w.beta) } });
    expect(new Date((await User.findById(w.ids.sam).lean()).enrollmentDate).getTime()).toBeGreaterThan(Date.now() - 60_000);
  });
});

describe("work that is not code", () => {
  it("takes a project link or a written answer, and asks for the right thing", async () => {
    const assignments = await import("@/app/api/assignments/route");
    const submissions = await import("@/app/api/submissions/route");
    const { Submission } = await import("@/lib/models");
    const made = await call(assignments.POST, { as: w.tokens.teacher, body: { cohortId: id(w.alpha), moduleId: id(w.mod), title: "Mini project", deadline: hours(72).toISOString(), problems: [
      { title: "Build a visualiser", difficulty: "MEDIUM", kind: "LINK" },
      { title: "Explain two pointers", difficulty: "EASY", kind: "TEXT" },
      { title: "Two Sum again", difficulty: "EASY" },
    ] } });
    expect(made.status).toBe(201);
    const [link, text, code] = made.data.problems.map((p: { _id: string; kind: string }) => p);
    expect([link.kind, text.kind, code.kind]).toEqual(["LINK", "TEXT", "CODE"]);
    const send = (problemId: string, body: object) => call(submissions.POST, { as: w.tokens.lee, body: { assignmentId: made.data._id, problemId, ...body } });

    expect((await send(link._id, { code: "this is not a link at all" })).status).toBe(400);
    expect((await send(link._id, { link: "javascript:alert(1)" })).status).toBe(400);
    const project = await send(link._id, { link: "https://github.com/lee/visualiser" });
    expect(project.status).toBe(201);
    const saved = await Submission.findById(project.data._id).lean();
    expect(saved.language).toBeUndefined();
    expect(saved.versions[0]).toMatchObject({ link: "https://github.com/lee/visualiser" });
    expect(saved.versions[0].code).toBeUndefined();

    expect((await send(text._id, { code: "short" })).status).toBe(400);
    const answer = await send(text._id, { code: "Two pointers walk in from both ends of a sorted array." });
    expect(answer.status).toBe(201);
    expect((await Submission.findById(answer.data._id).lean()).similarityFlags).toHaveLength(0);

    // Code problems still need a language and the code itself.
    expect((await send(code._id, { code: "def solve(nums): return sorted(nums)" })).status).toBe(400);
    expect((await send(code._id, { language: "PYTHON", link: "https://github.com/lee/x" })).status).toBe(400);
    expect((await send(code._id, { language: "PYTHON", code: "def solve(nums): return sorted(nums)" })).status).toBe(201);
  });
});

describe("quizzes", () => {
  const questions = [
    { text: "Lookup time in a hash map?", options: ["O(1)", "O(n)"], answer: 0, points: 1 },
    { text: "Structure behind a priority queue?", options: ["Stack", "Heap", "Queue"], answer: 1, points: 3 },
  ];
  it("marks answers, including unanswered ones", async () => {
    const { gradeQuiz, attemptDeadline } = await import("@/lib/quiz");
    expect(gradeQuiz(questions, [0, 1])).toMatchObject({ score: 4, total: 4, correct: [true, true] });
    expect(gradeQuiz(questions, [1, -1])).toMatchObject({ score: 0, correct: [false, false] });
    expect(gradeQuiz(questions, [0])).toMatchObject({ score: 1 });
    const started = new Date("2027-01-01T10:00:00Z");
    expect(attemptDeadline({}, started)).toBeNull();
    expect(attemptDeadline({ timeLimitMinutes: 10 }, started)?.toISOString()).toBe("2027-01-01T10:10:00.000Z");
    // A quiz that closes sooner than the timer cuts the attempt short.
    expect(attemptDeadline({ timeLimitMinutes: 10, closesAt: new Date("2027-01-01T10:04:00Z") }, started)?.toISOString()).toBe("2027-01-01T10:04:00.000Z");
  });
  it("runs a quiz from draft to marked attempt without leaking answers", async () => {
    const quizzes = await import("@/app/api/quizzes/route");
    const quiz = await import("@/app/api/quizzes/[id]/route");
    const start = await import("@/app/api/quizzes/[id]/start/route");
    const submit = await import("@/app/api/quizzes/[id]/submit/route");
    const { QuizAttempt } = await import("@/lib/models");
    const body = { cohortId: id(w.alpha), title: "Hashing check", timeLimitMinutes: 10, questions };
    expect((await call(quizzes.POST, { as: w.tokens.lee, body })).status).toBe(403);
    expect((await call(quizzes.POST, { as: w.tokens.betaTeacher, body })).status).toBe(403);
    expect((await call(quizzes.POST, { as: w.tokens.teacher, body: { ...body, questions: [{ text: "Broken?", options: ["a", "b"], answer: 4 }] } })).status).toBe(400);
    const made = await call(quizzes.POST, { as: w.tokens.teacher, body });
    expect(made.status).toBe(201);
    const quizId = made.data._id;

    // Drafts cannot be taken; other cohorts never can.
    expect((await call(start.POST, { as: w.tokens.lee, id: quizId })).status).toBe(404);
    expect((await call(quiz.PATCH, { as: w.tokens.betaTeacher, id: quizId, method: "PATCH", body: { status: "PUBLISHED" } })).status).toBe(403);
    expect((await call(quiz.PATCH, { as: w.tokens.teacher, id: quizId, method: "PATCH", body: { status: "PUBLISHED" } })).status).toBe(200);
    expect((await call(start.POST, { as: w.tokens.bea, id: quizId })).status).toBe(404);
    expect((await call(submit.POST, { as: w.tokens.lee, id: quizId, body: { answers: [0, 1] } })).status).toBe(409);

    const paper = await call(start.POST, { as: w.tokens.lee, id: quizId });
    expect(paper.status).toBe(200);
    expect(paper.data.questions).toHaveLength(2);
    expect(JSON.stringify(paper.data)).not.toContain("answer");
    expect(new Date(paper.data.deadline).getTime() - new Date(paper.data.startedAt).getTime()).toBe(600_000);
    // Starting again resumes the same attempt rather than resetting the clock.
    expect((await call(start.POST, { as: w.tokens.lee, id: quizId })).data.startedAt).toBe(paper.data.startedAt);

    const result = await call(submit.POST, { as: w.tokens.lee, id: quizId, body: { answers: [0, 0] } });
    expect(result.data).toMatchObject({ score: 1, total: 4, overtime: false });
    expect((await call(submit.POST, { as: w.tokens.lee, id: quizId, body: { answers: [0, 1] } })).status).toBe(409);
    expect((await call(start.POST, { as: w.tokens.lee, id: quizId })).status).toBe(409);

    // Answers handed in long after the timer ran out are not counted.
    const second = await call(quizzes.POST, { as: w.tokens.teacher, body: { ...body, title: "Timed out" } });
    await call(quiz.PATCH, { as: w.tokens.teacher, id: second.data._id, method: "PATCH", body: { status: "PUBLISHED" } });
    expect((await call(start.POST, { as: w.tokens.lee, id: second.data._id })).status).toBe(200);
    await QuizAttempt.updateOne({ quizId: second.data._id, studentId: w.ids.lee }, { startedAt: hours(-1) });
    expect((await call(submit.POST, { as: w.tokens.lee, id: second.data._id, body: { answers: [0, 1] } })).data).toMatchObject({ score: 0, total: 4, overtime: true });
    expect((await call(quiz.DELETE, { as: w.tokens.teacher, id: quizId, method: "DELETE" })).status).toBe(200);
    expect(await QuizAttempt.countDocuments({ quizId })).toBe(0);
  });
});

describe("ntfy", () => {
  it("gives each person a private channel and sends their notifications to it", async () => {
    const ntfy = await import("@/app/api/account/ntfy/route");
    const { ntfyOutbox } = await import("@/lib/ntfy");
    const { notify } = await import("@/lib/notify");
    const { User } = await import("@/lib/models");
    ntfyOutbox.length = 0;
    await notify([w.ids.lee], { type: "TEST", title: "Before setup" });
    expect(ntfyOutbox).toHaveLength(0);
    const first = await call(ntfy.POST, { as: w.tokens.lee, body: {} });
    expect(first.data.topic).toMatch(/^cohortly-[0-9a-f]{24}$/);
    expect(ntfyOutbox.at(-1)).toMatchObject({ topic: first.data.topic, title: "Cohortly is connected" });
    // Asking again keeps the same channel; rotating replaces it.
    expect((await call(ntfy.POST, { as: w.tokens.lee, body: {} })).data.topic).toBe(first.data.topic);
    const rotated = await call(ntfy.POST, { as: w.tokens.lee, body: { rotate: true } });
    expect(rotated.data.topic).not.toBe(first.data.topic);
    expect((await User.findById(w.ids.lee).lean()).ntfyTopic).toBeUndefined();

    ntfyOutbox.length = 0;
    await notify([w.ids.lee, w.ids.bea], { type: "TEST", title: "Feedback is in", message: "Open it", link: "/submissions" });
    expect(ntfyOutbox).toHaveLength(1);
    expect(ntfyOutbox[0]).toMatchObject({ topic: rotated.data.topic, title: "Feedback is in" });
    expect(ntfyOutbox[0].click).toMatch(/\/submissions$/);

    expect((await call(ntfy.DELETE, { as: w.tokens.lee, method: "DELETE" })).status).toBe(200);
    ntfyOutbox.length = 0;
    await notify([w.ids.lee], { type: "TEST", title: "After turning off" });
    expect(ntfyOutbox).toHaveLength(0);
  });
});

describe("learning and behaviour features", () => {
  let assignmentId: string, problems: { _id: string; title: string }[], submissionId: string;
  const mia = { id: "", token: "" };
  it("sets up an assignment with hints and tags", async () => {
    // A second Alpha student whose session no earlier test has touched.
    const { User } = await import("@/lib/models");
    const { createToken } = await import("@/lib/auth");
    const made0 = await User.create({ institutionId: w.institutionId, cohortId: w.alpha._id, name: "Mia Student", email: "mia.student@test.dev", role: "STUDENT", passwordHash: "x", status: "ACTIVE", enrollmentDate: hours(-24 * 60) });
    mia.id = String(made0._id); mia.token = await createToken(mia.id);
    const assignments = await import("@/app/api/assignments/route");
    const made = await call(assignments.POST, { as: w.tokens.teacher, body: { cohortId: id(w.alpha), moduleId: id(w.mod), title: "Patterns set", deadline: hours(48).toISOString(), problems: [
      { title: "Pair with target", difficulty: "EASY", tags: ["Two Pointers", "hashing"], hints: ["Sort first.", "Move the two ends inward."] },
      { title: "Longest window", difficulty: "MEDIUM", tags: ["sliding window"] },
    ] } });
    expect(made.status).toBe(201);
    assignmentId = made.data._id; problems = made.data.problems;
    expect(made.data.problems[0].tags).toEqual(["two pointers", "hashing"]);
    // Students never receive hints in the assignment list.
    const listed = await call(assignments.GET, { as: w.tokens.lee });
    expect(JSON.stringify(listed.data)).not.toContain("Sort first.");
    expect(JSON.stringify((await call(assignments.GET, { as: w.tokens.teacher })).data)).toContain("Sort first.");
  });

  it("reveals hints one at a time and remembers how many were used", async () => {
    const hints = await import("@/app/api/assignments/[id]/hints/route");
    const { HintUse } = await import("@/lib/models");
    const reveal = (token: string, problemId: string) => call(hints.POST, { as: token, id: assignmentId, body: { problemId } });
    expect((await reveal(w.tokens.teacher, problems[0]._id)).status).toBe(403);
    expect((await reveal(w.tokens.bea, problems[0]._id)).status).toBe(404);
    expect((await reveal(w.tokens.lee, problems[1]._id)).status).toBe(404);
    expect((await reveal(w.tokens.lee, problems[0]._id)).data).toEqual({ total: 2, revealed: ["Sort first."] });
    expect((await reveal(w.tokens.lee, problems[0]._id)).data.revealed).toHaveLength(2);
    expect((await reveal(w.tokens.lee, problems[0]._id)).data.revealed).toHaveLength(2);
    expect((await HintUse.findOne({ studentId: w.ids.lee, assignmentId }).lean()).count).toBe(2);
    // Staff can rewrite hints and tags; other cohorts' staff cannot.
    expect((await call(hints.PUT, { as: w.tokens.betaTeacher, id: assignmentId, method: "PUT", body: { problemId: problems[1]._id, hints: ["x"] } })).status).toBe(403);
    expect((await call(hints.PUT, { as: w.tokens.teacher, id: assignmentId, method: "PUT", body: { problemId: problems[1]._id, hints: ["Grow, then shrink."], tags: ["Sliding Window", "sliding window"] } })).data).toMatchObject({ tags: ["sliding window"] });
  });

  it("records confidence, effort and the first time a problem was opened", async () => {
    const submissions = await import("@/app/api/submissions/route");
    const { logActivity } = await import("@/lib/activity");
    const { effortFor } = await import("@/lib/behaviour");
    const { Activity, Submission } = await import("@/lib/models");
    const lee = { id: w.ids.lee, institutionId: w.institutionId, cohortId: id(w.alpha), role: "STUDENT" };
    const refId = `${assignmentId}:${problems[0]._id}`;
    await logActivity(lee, { type: "PROBLEM_OPEN", refId, once: true });
    await logActivity(lee, { type: "PROBLEM_OPEN", refId, once: true });
    await logActivity({ ...lee, id: w.ids.teacher, role: "INSTRUCTOR" }, { type: "LOGIN" });
    expect(await Activity.countDocuments({ refId })).toBe(1);
    expect(await Activity.countDocuments({ userId: w.ids.teacher })).toBe(0);
    await Activity.updateOne({ refId }, { at: hours(-2) });
    const sent = await call(submissions.POST, { as: w.tokens.lee, body: { assignmentId, problemId: problems[0]._id, language: "PYTHON", code: CODE, confidence: "SURE" } });
    expect(sent.status).toBe(201);
    submissionId = sent.data._id;
    const saved = await Submission.findById(submissionId).lean();
    expect(saved.versions[0].confidence).toBe("SURE");
    const effort = await effortFor(w.ids.lee, assignmentId, problems[0]._id, saved.versions);
    expect(effort).toMatchObject({ attempts: 1, hints: 2 });
    expect(Math.round(effort.openToSubmit! / 3_600_000)).toBe(2);
  });

  it("keeps a mistake journal that only its owner can write to", async () => {
    const evaluate = await import("@/app/api/submissions/[id]/evaluate/route");
    const mistakes = await import("@/app/api/mistakes/route");
    const mistake = await import("@/app/api/mistakes/[id]/route");
    const { mistakesFor } = await import("@/lib/learn");
    expect((await call(evaluate.POST, { as: w.tokens.teacher, id: submissionId, body: { status: "CHANGES_REQUESTED", marks: 40, comments: "Misses the empty case." } })).status).toBe(200);
    const entry = { submissionId, category: "Missed an edge case", note: "Forgot the empty array" };
    expect((await call(mistakes.POST, { as: w.tokens.teacher, body: entry })).status).toBe(403);
    expect((await call(mistakes.POST, { as: mia.token, body: entry })).status).toBe(404);
    expect((await call(mistakes.POST, { as: w.tokens.lee, body: { ...entry, category: "Laziness" } })).status).toBe(400);
    const made = await call(mistakes.POST, { as: w.tokens.lee, body: entry });
    expect(made.data).toMatchObject({ problemTitle: "Pair with target" });
    await call(mistakes.POST, { as: w.tokens.lee, body: { category: "Missed an edge case", note: "Single element" } });
    await call(mistakes.POST, { as: w.tokens.lee, body: { category: "Wrong approach", note: "Brute force first" } });
    const journal = await mistakesFor(w.institutionId, w.ids.lee);
    expect(journal.counts[0]).toEqual({ category: "Missed an edge case", count: 2 });
    expect((await call(mistake.DELETE, { as: mia.token, id: made.data._id, method: "DELETE" })).status).toBe(404);
    expect((await call(mistake.DELETE, { as: w.tokens.lee, id: made.data._id, method: "DELETE" })).status).toBe(200);
  });

  it("brings an approved problem back for revision at growing gaps", async () => {
    const submissions = await import("@/app/api/submissions/route");
    const evaluate = await import("@/app/api/submissions/[id]/evaluate/route");
    const revision = await import("@/app/api/revisions/[id]/route");
    const { Revision } = await import("@/lib/models");
    const { markRevision, revisionsFor, patternStats } = await import("@/lib/learn");
    await call(submissions.POST, { as: w.tokens.lee, body: { assignmentId, problemId: problems[0]._id, language: "PYTHON", code: CODE + "\n# handles empty" } });
    expect(await Revision.countDocuments({ studentId: w.ids.lee, assignmentId })).toBe(0);
    expect((await call(evaluate.POST, { as: w.tokens.teacher, id: submissionId, body: { status: "APPROVED", marks: 90, comments: "Good." } })).status).toBe(200);
    const item = await Revision.findOne({ studentId: w.ids.lee, assignmentId }).lean();
    expect(item).toMatchObject({ title: "Pair with target", stage: 0 });
    expect(Math.round((new Date(item.dueAt).getTime() - Date.now()) / 86_400_000)).toBe(3);
    const rid = String(item._id);
    expect((await call(revision.POST, { as: w.tokens.lee, id: rid, body: { remembered: true } })).status).toBe(409);
    expect((await call(revision.POST, { as: mia.token, id: rid, body: { remembered: true } })).status).toBe(404);
    const lee = { id: w.ids.lee, institutionId: w.institutionId, cohortId: id(w.alpha), role: "STUDENT" } as Parameters<typeof markRevision>[0];
    const day = 86_400_000, t0 = Date.now() + 4 * day;
    expect((await revisionsFor(w.ids.lee, t0)).due).toHaveLength(1);
    const first = await markRevision(lee, rid, true, t0);
    expect(first).toMatchObject({ stage: 1, done: false });
    expect(new Date(first.dueAt).getTime() - t0).toBe(7 * day);
    // Forgetting sends it back to the start.
    expect(await markRevision(lee, rid, false, t0 + 8 * day)).toMatchObject({ stage: 0, done: false });
    const t1 = t0 + 12 * day;
    await markRevision(lee, rid, true, t1);
    await markRevision(lee, rid, true, t1 + 8 * day);
    expect(await markRevision(lee, rid, true, t1 + 30 * day)).toMatchObject({ stage: 3, done: true });
    await expect(markRevision(lee, rid, true, t1 + 60 * day)).rejects.toMatchObject({ status: 409 });
    expect((await revisionsFor(w.ids.lee, t1 + 60 * day)).learned).toBe(1);

    // Pattern tags: weakest first.
    const patterns = await patternStats(w.institutionId, w.alpha._id, w.ids.lee);
    expect(patterns.find(p => p.tag === "two pointers")).toEqual({ tag: "two pointers", assigned: 1, attempted: 1, approved: 1 });
    expect(patterns[0]).toEqual({ tag: "sliding window", assigned: 1, attempted: 0, approved: 0 });
  });

  it("queues doubts until staff answer or the asker resolves them", async () => {
    const doubts = await import("@/app/api/doubts/route");
    const discussions = await import("@/app/api/discussions/route");
    const discussion = await import("@/app/api/discussions/[id]/route");
    const { openDoubtCount } = await import("@/lib/doubts");
    const teacher = { id: w.ids.teacher, institutionId: w.institutionId, role: "INSTRUCTOR", cohortId: id(w.alpha) } as Parameters<typeof openDoubtCount>[0];
    const before = await openDoubtCount(teacher);
    expect((await call(doubts.POST, { as: w.tokens.lee, body: { target: `ASSIGNMENT:${id(w.betaAssignment)}`, body: "Not my cohort" } })).status).toBe(404);
    const asked = await call(doubts.POST, { as: w.tokens.lee, body: { target: `ASSIGNMENT:${assignmentId}`, body: "Why sort first?" } });
    expect(asked.status).toBe(201);
    const second = await call(doubts.POST, { as: w.tokens.lee, body: { target: `ASSIGNMENT:${assignmentId}`, body: "Is O(n log n) fine?" } });
    expect(await openDoubtCount(teacher)).toBe(before + 2);
    expect((await call(doubts.GET, { as: w.tokens.bea })).data.some((d: { body: string }) => d.body === "Why sort first?")).toBe(false);
    // A classmate's reply does not close it; a staff reply does.
    await call(discussions.POST, { as: mia.token, body: { targetType: "ASSIGNMENT", targetId: assignmentId, parentId: asked.data._id, body: "So the ends can move." } });
    expect(await openDoubtCount(teacher)).toBe(before + 2);
    await call(discussions.POST, { as: w.tokens.teacher, body: { targetType: "ASSIGNMENT", targetId: assignmentId, parentId: asked.data._id, body: "Sorting lets you discard half each step." } });
    expect(await openDoubtCount(teacher)).toBe(before + 1);
    expect((await call(discussion.PATCH, { as: mia.token, id: second.data._id, method: "PATCH", body: { resolved: true } })).status).toBe(403);
    expect((await call(discussion.PATCH, { as: w.tokens.lee, id: second.data._id, method: "PATCH", body: { resolved: true } })).status).toBe(200);
    expect(await openDoubtCount(teacher)).toBe(before);
    const mine = (await call(doubts.GET, { as: w.tokens.lee })).data.find((d: { id: string }) => d.id === asked.data._id);
    expect(mine).toMatchObject({ answered: true, open: false, mine: true });
    expect(mine.replies).toHaveLength(2);
  });

  it("pairs a cohort for mock interviews and keeps feedback between partners", async () => {
    const mocks = await import("@/app/api/mocks/route");
    const feedback = await import("@/app/api/mocks/[id]/feedback/route");
    const { roundsFor } = await import("@/lib/mock");
    expect((await call(mocks.POST, { as: w.tokens.lee, body: { cohortId: id(w.alpha), title: "Round one" } })).status).toBe(403);
    expect((await call(mocks.POST, { as: w.tokens.betaTeacher, body: { cohortId: id(w.alpha), title: "Round one" } })).status).toBe(403);
    const round = await call(mocks.POST, { as: w.tokens.teacher, body: { cohortId: id(w.alpha), title: "Round one" } });
    expect(round.status).toBe(201);
    const group = (round.data.pairs as { a: string; b: string; c?: string }[]).map(p => [p.a, p.b, p.c].filter(Boolean).map(String)).find(g => g.includes(w.ids.lee))!;
    expect(group).toBeDefined();
    const partner = group.find(x => x !== w.ids.lee)!;
    const form = { problemSolving: 4, communication: 3, code: 5, comment: "Clear thinking, talk more." };
    expect((await call(feedback.POST, { as: w.tokens.lee, id: round.data._id, body: { ...form, to: w.ids.lee } })).status).toBe(400);
    expect((await call(feedback.POST, { as: w.tokens.lee, id: round.data._id, body: { ...form, to: w.ids.bea } })).status).toBe(400);
    expect((await call(feedback.POST, { as: w.tokens.bea, id: round.data._id, body: { ...form, to: w.ids.lee } })).status).toBe(404);
    expect((await call(feedback.POST, { as: w.tokens.lee, id: round.data._id, body: { ...form, to: partner, code: 9 } })).status).toBe(400);
    expect((await call(feedback.POST, { as: w.tokens.lee, id: round.data._id, body: { ...form, to: partner } })).status).toBe(200);
    // Sending again replaces the earlier feedback.
    await call(feedback.POST, { as: w.tokens.lee, id: round.data._id, body: { ...form, to: partner, code: 2 } });
    const staffView = (await roundsFor({ id: w.ids.teacher, institutionId: w.institutionId, role: "INSTRUCTOR", cohortId: id(w.alpha) } as Parameters<typeof roundsFor>[0])).find(r => r.id === round.data._id)!;
    expect(staffView.feedback).toHaveLength(1);
    expect(staffView.feedback[0].code).toBe(2);
    expect(await roundsFor({ id: w.ids.bea, institutionId: w.institutionId, role: "STUDENT", cohortId: id(w.beta) } as Parameters<typeof roundsFor>[0])).toHaveLength(0);
  });

  it("takes one weekly check-in per student and averages them", async () => {
    const pulse = await import("@/app/api/pulse/route");
    const { pulseDue, cohortPulse } = await import("@/lib/pulse");
    const lee = { id: w.ids.lee, institutionId: w.institutionId, role: "STUDENT", cohortId: id(w.alpha) } as Parameters<typeof pulseDue>[0];
    expect(await pulseDue(lee)).toBe(true);
    expect((await call(pulse.POST, { as: w.tokens.teacher, body: { difficulty: 3, confidence: 3 } })).status).toBe(403);
    expect((await call(pulse.POST, { as: w.tokens.lee, body: { difficulty: 6, confidence: 3 } })).status).toBe(400);
    expect((await call(pulse.POST, { as: w.tokens.lee, body: { difficulty: 5, confidence: 4 } })).status).toBe(200);
    expect((await call(pulse.POST, { as: w.tokens.lee, body: { difficulty: 4, confidence: 2, note: "Lost on windows" } })).status).toBe(200);
    await call(pulse.POST, { as: mia.token, body: { difficulty: 2, confidence: 4 } });
    expect(await pulseDue(lee)).toBe(false);
    const summary = await cohortPulse(w.institutionId, id(w.alpha));
    expect(summary.weeks.at(-1)).toMatchObject({ label: "This week", count: 2, difficulty: 3, confidence: 3 });
    expect(summary.latest.get(w.ids.lee)).toMatchObject({ confidence: 2, note: "Lost on windows" });
  });

  it("shows behaviour in insights, the timeline and material usage", async () => {
    const track = await import("@/app/api/track/route");
    const { cohortInsights } = await import("@/lib/insights");
    const { studentTimeline } = await import("@/lib/activity");
    const { materialUsage } = await import("@/lib/behaviour");
    const lee = (await cohortInsights(w.institutionId, id(w.alpha))).students.find(s => s.id === w.ids.lee)!;
    expect(lee.behaviour.hints).toBe(2);
    expect(lee.behaviour.pulse).toMatchObject({ confidence: 2, weeksAgo: 0 });
    expect(lee.behaviour.trend.weeks).toHaveLength(6);
    expect(lee.behaviour.timing.early).toBeGreaterThan(0);
    expect(lee.risk.reasons).toContain("reported low confidence in the weekly check-in");

    expect((await call(track.POST, { as: w.tokens.lee, body: { moduleId: id(w.mod), item: "note:abc", label: "Hashing notes" } })).status).toBe(200);
    await call(track.POST, { as: w.tokens.lee, body: { moduleId: id(w.mod), item: "note:abc", label: "Hashing notes" } });
    await call(track.POST, { as: w.tokens.teacher, body: { moduleId: id(w.mod), item: "note:abc", label: "Hashing notes" } });
    const usage = await materialUsage(w.institutionId, id(w.mod), [w.ids.lee, mia.id]);
    expect(usage.opened("note:abc")).toBe(1);
    expect(usage.opened("note:other")).toBe(0);
    const timeline = await studentTimeline(w.institutionId, w.ids.lee);
    const texts = timeline.map(e => e.text).join("\n");
    for (const part of ["Opened: Hashing notes", "Submitted: Pair with target", "Resubmitted (attempt 2): Pair with target", "Logged a mistake", "Weekly check-in"]) expect(texts).toContain(part);
    expect([...timeline].sort((a, b) => b.at.localeCompare(a.at))).toEqual(timeline);
  });

  it("stores quiz confidence and sends the weekly digest once", async () => {
    const quizzes = await import("@/app/api/quizzes/route");
    const quiz = await import("@/app/api/quizzes/[id]/route");
    const start = await import("@/app/api/quizzes/[id]/start/route");
    const submit = await import("@/app/api/quizzes/[id]/submit/route");
    const { QuizAttempt, Notification } = await import("@/lib/models");
    const { sendWeeklyDigests } = await import("@/lib/reminders");
    const made = await call(quizzes.POST, { as: w.tokens.teacher, body: { cohortId: id(w.alpha), title: "Sure check", questions: [{ text: "One plus one?", options: ["2", "3"], answer: 0 }, { text: "Two plus two?", options: ["5", "4"], answer: 1 }] } });
    await call(quiz.PATCH, { as: w.tokens.teacher, id: made.data._id, method: "PATCH", body: { status: "PUBLISHED" } });
    await call(start.POST, { as: w.tokens.lee, id: made.data._id });
    await call(submit.POST, { as: w.tokens.lee, id: made.data._id, body: { answers: [0, 0], confidence: [2, 2] } });
    expect((await QuizAttempt.findOne({ quizId: made.data._id, studentId: w.ids.lee }).lean()).confidence).toEqual([2, 2]);
    const { cohortInsights } = await import("@/lib/insights");
    expect((await cohortInsights(w.institutionId, id(w.alpha))).students.find(s => s.id === w.ids.lee)!.behaviour.sureButWrong).toBe(1);

    const now = new Date(Date.now() + 14 * 86_400_000);
    expect(await sendWeeklyDigests(now)).toBeGreaterThan(0);
    expect(await sendWeeklyDigests(now)).toBe(0);
    const digest = await Notification.findOne({ userId: w.ids.teacher, type: "DIGEST" }).sort({ createdAt: -1 }).lean();
    expect(digest.message).toContain("Alpha");
    expect(await Notification.countDocuments({ userId: w.ids.lee, type: "DIGEST" })).toBe(0);
  });
});

describe("profile", () => {
  it("lets a person edit their own details but not their role or email", async () => {
    const account = await import("@/app/api/account/route");
    const { User } = await import("@/lib/models");
    const patch = (body: unknown) => call(account.PATCH, { as: w.tokens.lee, method: "PATCH", body });
    expect((await patch({ name: "L" })).status).toBe(400);
    expect((await patch({ github: "https://evil.example/github.com/x" })).status).toBe(400);
    expect((await patch({ leetcodeUsername: "https://leetcode.com/u/lee" })).status).toBe(400);
    expect((await patch({ name: "Lee Updated", bio: "Likes graphs", github: "https://github.com/lee", linkedin: "https://www.linkedin.com/in/lee", phone: "+91 98765 43210", role: "ADMIN", email: "x@y.z" })).status).toBe(200);
    const saved = await User.findById(w.ids.lee).lean();
    expect(saved).toMatchObject({ name: "Lee Updated", bio: "Likes graphs", github: "https://github.com/lee", role: "STUDENT" });
    expect(saved.email).not.toBe("x@y.z");
    // Null clears a field; the old preference call still works alone.
    expect((await patch({ bio: null })).status).toBe(200);
    expect((await patch({ emailNotifications: false })).status).toBe(200);
    expect(await User.findById(w.ids.lee).lean()).toMatchObject({ bio: "", name: "Lee Updated", emailNotifications: false });
  });
});

describe("bulk upload", () => {
  const send = async (as: string, body: unknown) => call((await import("@/app/api/import/route")).POST, { as, body });

  it("is for staff only and previews without writing", async () => {
    const { Practice } = await import("@/lib/models");
    const rows = [{ title: "Bulk One", link: "https://leetcode.com/problems/one/", difficulty: "easy", tags: "arrays|hashing" }, { title: "Bulk One" }, { title: "X" }, { title: "Bulk Hard", difficulty: "impossible" }];
    expect((await send(w.tokens.lee, { kind: "daily", rows })).status).toBe(403);
    const before = await Practice.countDocuments({ institutionId: w.institutionId });
    const preview = await send(w.tokens.teacher, { kind: "daily", rows });
    expect(preview.status).toBe(200);
    expect(preview.data).toMatchObject({ committed: false, valid: 1, invalid: 3 });
    expect(await Practice.countDocuments({ institutionId: w.institutionId })).toBe(before);
    expect((await send(w.tokens.teacher, { kind: "daily", rows, commit: true })).status).toBe(201);
    expect(await Practice.findOne({ title: "Bulk One" }).lean()).toMatchObject({ difficulty: "EASY", tags: ["arrays", "hashing"] });
    // A second upload of the same file adds nothing.
    expect((await send(w.tokens.teacher, { kind: "daily", rows, commit: true })).data).toMatchObject({ valid: 0 });
    expect(await Practice.countDocuments({ institutionId: w.institutionId })).toBe(before + 1);
  });

  it("builds a cohort's assignments from rows that share an assignment name", async () => {
    const { Assignment } = await import("@/lib/models");
    const mod = w.mod.name as string;
    const rows = [
      { assignment: "CSV week 1", module: mod, problem: "Two Sum", link: "https://leetcode.com/problems/two-sum/", difficulty: "easy", tags: "arrays|hashing", deadline: "2030-01-31" },
      { assignment: "CSV week 1", module: mod, problem: "3Sum", difficulty: "medium", points: "50" },
      { assignment: "CSV week 1", module: mod, problem: "Two Sum" },
      { assignment: "CSV week 2", module: "No such module", problem: "LRU Cache", difficulty: "hard" },
      { assignment: "CSV week 2", module: mod, problem: "LRU Cache", difficulty: "tricky" },
      { assignment: "CSV week 2", module: mod, problem: "LRU Cache", difficulty: "hard" },
    ];
    const body = { kind: "assignments", cohortId: id(w.alpha), rows };
    expect((await send(w.tokens.lee, body)).status).toBe(403);
    expect((await send(w.tokens.teacher, { kind: "assignments", rows })).status).toBe(400);
    // An instructor cannot upload into a cohort they do not teach.
    expect((await send(w.tokens.betaTeacher, body)).status).toBe(403);
    const before = await Assignment.countDocuments({ cohortId: w.alpha._id });
    expect((await send(w.tokens.teacher, body)).data).toMatchObject({ committed: false, valid: 3, invalid: 3 });
    expect(await Assignment.countDocuments({ cohortId: w.alpha._id })).toBe(before);
    expect((await send(w.tokens.teacher, { ...body, commit: true })).status).toBe(201);
    const one = await Assignment.findOne({ cohortId: w.alpha._id, title: "CSV week 1" }).lean();
    expect(String(one.moduleId)).toBe(id(w.mod));
    expect(one.deadline.toISOString().slice(0, 10)).toBe("2030-01-31");
    expect(one.problems.map((p: { title: string; points: number; tags: string[] }) => `${p.title} ${p.points} ${p.tags.join("+")}`)).toEqual(["Two Sum 10 arrays+hashing", "3Sum 50 "]);
    expect((await Assignment.findOne({ cohortId: w.alpha._id, title: "CSV week 2" }).lean()).problems).toHaveLength(1);
    // The same file again adds nothing.
    expect((await send(w.tokens.teacher, { ...body, commit: true })).data).toMatchObject({ valid: 0 });
    await Assignment.deleteMany({ cohortId: w.alpha._id, title: /^CSV week/ });
  });

  it("numbers new modules around the positions already taken", async () => {
    const { Module } = await import("@/lib/models");
    const top = (await Module.find({ institutionId: w.institutionId }).sort({ order: -1 }).limit(1).lean())[0].order;
    const rows = [
      { name: "Bulk Graphs", objectives: "BFS|DFS", status: "draft" }, { name: "Bulk Tries", position: String(top + 1) },
      { name: "Bulk Heaps", position: String(w.mod.order) }, { name: "Bulk Graphs" }, { name: "Bulk Bad", position: "two" },
    ];
    const res = (await send(w.tokens.admin, { kind: "modules", rows, commit: true })).data;
    expect(res).toMatchObject({ valid: 2, invalid: 3 });
    expect(await Module.findOne({ name: "Bulk Tries" }).lean()).toMatchObject({ order: top + 1, status: "PUBLISHED", minimumVerified: 3 });
    expect(await Module.findOne({ name: "Bulk Graphs" }).lean()).toMatchObject({ order: top + 2, status: "DRAFT", objectives: ["BFS", "DFS"] });
  });

  it("builds modules and their material from one curriculum file", async () => {
    const { Module } = await import("@/lib/models");
    const rows = [
      { module: "Bulk DP", type: "module", description: "Dynamic programming" },
      { module: "Bulk DP", type: "note", title: "DP patterns", link: "https://example.com/dp" },
      { module: "Bulk DP", type: "video", title: "DP intro", link: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" },
      { module: "Bulk DP", type: "video", title: "Not a video", link: "https://example.com/v" },
      { module: "Bulk DP", type: "practice", title: "Climbing Stairs", link: "https://leetcode.com/problems/climbing-stairs/", difficulty: "easy" },
      { module: "Bulk DP", type: "note", title: "No link" },
      { module: w.mod.name, type: "practice", title: "Bulk Extra", difficulty: "hard" },
      { module: "Bulk DP", type: "quiz", title: "Nope" },
    ];
    const preview = (await send(w.tokens.teacher, { kind: "curriculum", rows })).data;
    expect(preview).toMatchObject({ valid: 5, invalid: 3 });
    expect(await Module.findOne({ name: "Bulk DP" })).toBeNull();
    expect((await send(w.tokens.teacher, { kind: "curriculum", rows, commit: true })).status).toBe(201);
    const dp = await Module.findOne({ name: "Bulk DP" }).lean();
    expect(dp).toMatchObject({ description: "Dynamic programming" });
    expect([dp.notes.length, dp.videos.length, dp.practice.length]).toEqual([1, 1, 1]);
    expect(dp.videos[0].youtubeId).toBe("dQw4w9WgXcQ");
    const old = await Module.findById(w.mod._id).lean();
    expect(old.practice.some((p: { title: string; difficulty: string }) => p.title === "Bulk Extra" && p.difficulty === "HARD")).toBe(true);
    // Uploading it again changes nothing.
    expect((await send(w.tokens.teacher, { kind: "curriculum", rows, commit: true })).data).toMatchObject({ valid: 0 });
  });
});

describe("cohorts and joining", () => {
  const post = async (path: "cohorts" | "join" | "requests", options: Parameters<typeof call>[1]) => {
    const handler = path === "cohorts" ? (await import("@/app/api/cohorts/route")).POST : path === "join" ? (await import("@/app/api/join/route")).POST : (await import("@/app/api/join-requests/route")).POST;
    return call(handler, options);
  };
  const dates = { startDate: "2027-06-01", endDate: "2027-09-01" };
  let cohortId = "", code = "";

  it("lets an instructor create a cohort they then teach, and an admin pick the instructors", async () => {
    const { Cohort } = await import("@/lib/models");
    expect((await post("cohorts", { as: w.tokens.lee, body: { name: "Nope", code: "NOPE", ...dates } })).status).toBe(403);
    const mine = await post("cohorts", { as: w.tokens.teacher, body: { name: "Gamma", code: "GAM1", ...dates, instructorIds: [w.ids.betaTeacher] } });
    expect(mine.status).toBe(201);
    cohortId = id(mine.data);
    code = mine.data.joinCode;
    expect(code).toMatch(/^[A-Z2-9]{8}$/);
    expect(mine.data.instructorIds.map(String)).toEqual([w.ids.teacher]);
    expect((await post("cohorts", { as: w.tokens.teacher, body: { name: "Gamma again", code: "GAM1", ...dates } })).status).toBe(409);
    const byAdmin = await post("cohorts", { as: w.tokens.admin, body: { name: "Delta", code: "DEL1", ...dates, instructorIds: [w.ids.betaTeacher] } });
    expect(byAdmin.data.instructorIds.map(String)).toEqual([w.ids.betaTeacher]);
    expect((await post("cohorts", { as: w.tokens.admin, body: { name: "Bad", code: "BAD1", ...dates, instructorIds: [w.ids.lee] } })).status).toBe(400);
    // An instructor edits their own cohort but not who teaches it, and not someone else's cohort.
    const patch = (await import("@/app/api/cohorts/[id]/route")).PATCH;
    expect((await call(patch, { as: w.tokens.teacher, id: cohortId, method: "PATCH", body: { name: "Gamma 2" } })).status).toBe(200);
    expect((await call(patch, { as: w.tokens.teacher, id: cohortId, method: "PATCH", body: { instructorIds: [w.ids.betaTeacher] } })).status).toBe(403);
    expect((await call(patch, { as: w.tokens.betaTeacher, id: cohortId, method: "PATCH", body: { name: "Stolen" } })).status).toBe(403);
    expect((await Cohort.findById(cohortId).lean()).name).toBe("Gamma 2");
  });

  it("registers a student who can do nothing until a join code is approved", async () => {
    const { CohortRequest, User, Notification } = await import("@/lib/models");
    const { createToken } = await import("@/lib/auth");
    const register = (await import("@/app/api/auth/register/route")).POST;
    const join = await import("@/app/api/join/route");
    const requests = await import("@/app/api/join-requests/route");
    const modules = (await import("@/app/api/modules/route")).GET;
    const person = (n: number) => ({ name: `Joiner ${n}`, email: `joiner${n}@example.com`, password: "a-long-password" });
    expect((await call(register, { body: { ...person(1), password: "short" } })).status).toBe(400);
    expect((await call(register, { body: { ...person(1), email: "joiner1@example.com", role: "ADMIN", cohortId: cohortId } })).status).toBe(201);
    expect((await call(register, { body: person(1) })).status).toBe(409);
    for (const n of [2, 3, 4]) expect((await call(register, { body: person(n) })).status).toBe(201);
    const made = await User.find({ email: /^joiner/ }).sort({ email: 1 }).lean();
    expect(made.map((u: { role: string; cohortId?: unknown }) => [u.role, u.cohortId])).toEqual(Array(4).fill(["STUDENT", undefined]));
    expect(String(made[0].institutionId)).toBe(w.institutionId);
    const tokens = await Promise.all(made.map((u: { _id: unknown }) => createToken(String(u._id))));
    // Registered and signed in, but shut out of everything except joining.
    expect((await call(modules, { as: tokens[0] })).status).toBe(403);
    expect((await call(join.POST, { body: { code } })).status).toBe(401);
    expect((await call(join.POST, { as: w.tokens.lee, body: { code } })).status).toBe(409);
    expect((await call(join.POST, { as: tokens[0], body: { code: "WRONG123" } })).status).toBe(400);
    // The code works with lower case and a dash, as students will type it.
    const first = await call(join.POST, { as: tokens[0], body: { code: `${code.slice(0, 4)}-${code.slice(4)}`.toLowerCase() } });
    expect(first.status).toBe(201);
    expect(first.data).toEqual({ cohort: "Gamma 2" });
    for (const t of [tokens[0], tokens[1], tokens[2], tokens[3]]) expect((await call(join.POST, { as: t, body: { code } })).status).toBe(201);
    expect(await CohortRequest.countDocuments({})).toBe(4);
    expect(await Notification.countDocuments({ userId: w.ids.teacher, type: "JOIN" })).toBe(4);
    expect((await call(modules, { as: tokens[0] })).status).toBe(403);

    expect((await call(requests.GET, { as: w.tokens.lee })).status).toBe(403);
    expect((await call(requests.GET, { as: w.tokens.betaTeacher })).data).toHaveLength(0);
    const mine = (await call(requests.GET, { as: w.tokens.teacher })).data;
    expect(mine).toHaveLength(4);
    expect(mine[0].userId).toMatchObject({ name: "Joiner 1", email: "joiner1@example.com" });
    const ids = mine.map(id);
    // Another cohort's instructor cannot decide these.
    expect((await call(requests.POST, { as: w.tokens.betaTeacher, body: { ids, action: "APPROVE" } })).status).toBe(404);
    expect((await call(requests.POST, { as: w.tokens.teacher, body: { ids: [ids[3]], action: "DECLINE" } })).data).toMatchObject({ done: 1 });
    expect((await call(requests.POST, { as: w.tokens.teacher, body: { ids: ids.slice(0, 3), action: "APPROVE" } })).data).toMatchObject({ done: 3 });
    expect(await CohortRequest.countDocuments({})).toBe(0);
    expect(String((await User.findOne({ email: "joiner2@example.com" }).lean()).cohortId)).toBe(cohortId);
    expect((await User.findOne({ email: "joiner4@example.com" }).lean()).cohortId).toBeUndefined();
    expect((await call(modules, { as: tokens[0] })).status).toBe(200);
    expect((await call(modules, { as: tokens[3] })).status).toBe(403);
    // The declined student can ask again, and can withdraw the request.
    expect((await call(join.POST, { as: tokens[3], body: { code } })).status).toBe(201);
    expect((await call(join.DELETE, { as: tokens[3], method: "DELETE" })).data).toEqual({ cancelled: true });
    expect(await CohortRequest.countDocuments({})).toBe(0);
  });

  it("stops accepting a code that was replaced or closed", async () => {
    const { User } = await import("@/lib/models");
    const { createToken } = await import("@/lib/auth");
    const joinCode = (await import("@/app/api/cohorts/[id]/join-code/route")).POST;
    const join = (await import("@/app/api/join/route")).POST;
    const late = await createToken(String((await User.findOne({ email: "joiner4@example.com" }).lean())._id));
    expect((await call(joinCode, { as: w.tokens.betaTeacher, id: cohortId, body: { action: "ROTATE" } })).status).toBe(403);
    const rotated = await call(joinCode, { as: w.tokens.teacher, id: cohortId, body: { action: "ROTATE" } });
    expect(rotated.data.joinCode).not.toBe(code);
    expect((await call(join, { as: late, body: { code } })).status).toBe(400);
    expect((await call(joinCode, { as: w.tokens.teacher, id: cohortId, body: { action: "CLOSE" } })).data.joinOpen).toBe(false);
    expect((await call(join, { as: late, body: { code: rotated.data.joinCode } })).status).toBe(400);
    expect((await call(joinCode, { as: w.tokens.admin, id: cohortId, body: { action: "OPEN" } })).data.joinOpen).toBe(true);
    expect((await call(join, { as: late, body: { code: rotated.data.joinCode } })).status).toBe(201);
  });
});

describe("learning progress", () => {
  it("lets a student tick off material in their own course and see where to continue", async () => {
    const { Module, LearnDone } = await import("@/lib/models");
    const learn = await import("@/app/api/learn/route");
    const mod = await Module.findById(w.mod._id);
    mod.videos.push({ title: "Track video", youtubeId: "dQw4w9WgXcQ" });
    mod.notes.push({ title: "Track note", url: "https://example.com/notes/track-note-for-learning-progress" });
    mod.practice.push({ title: "Track practice", url: "https://example.com/p", difficulty: "EASY" });
    await mod.save();
    const video = `video:${mod.videos.at(-1)._id}`, note = "note:" + "https://example.com/notes/track-note-for-learning-progress".slice(-24);
    const before = (await call(learn.GET, { as: w.tokens.lee })).data;
    const mine = (data: { modules: { id: string; done: number; total: number; next?: { key: string } }[] }) => data.modules.find(m => m.id === id(w.mod))!;
    expect(mine(before).total).toBeGreaterThanOrEqual(3);
    expect(mine(before).done).toBe(0);
    const tick = (as: string, item: string, done = true, moduleId = id(w.mod)) => call(learn.POST, { as, body: { moduleId, item, done } });
    expect((await tick(w.tokens.teacher, video)).status).toBe(403);
    expect((await tick(w.tokens.lee, "video:000000000000000000000000")).status).toBe(404);
    expect([403, 404]).toContain((await tick(w.tokens.outsider, video)).status);
    expect((await tick(w.tokens.lee, video)).status).toBe(200);
    expect((await tick(w.tokens.lee, video)).status).toBe(200);
    expect((await tick(w.tokens.lee, note)).status).toBe(200);
    expect(await LearnDone.countDocuments({ userId: w.ids.lee })).toBe(2);
    const after = (await call(learn.GET, { as: w.tokens.lee })).data;
    expect(mine(after).done).toBe(2);
    expect(after.done).toBe(before.done + 2);
    expect(after.percent).toBeGreaterThan(before.percent);
    expect(after.current.next.key).not.toBe(video);
    // Someone else's ticks are their own, and a tick can be cleared.
    expect((await call(learn.GET, { as: w.tokens.bea })).data.modules?.find((m: { id: string }) => m.id === id(w.mod))?.done ?? 0).toBe(0);
    expect((await tick(w.tokens.lee, video, false)).data).toEqual({ item: video, done: false });
    expect(mine((await call(learn.GET, { as: w.tokens.lee })).data).done).toBe(1);
  });

  it("shows instructors how far each student of a cohort has got", async () => {
    const { cohortLearning, moduleDone, learningPath } = await import("@/lib/path");
    const { Module } = await import("@/lib/models");
    const cohort = await cohortLearning(w.institutionId, id(w.alpha));
    expect(cohort.total).toBeGreaterThanOrEqual(3);
    expect(cohort.of(w.ids.lee)).toMatchObject({ done: 1, total: cohort.total });
    expect(cohort.of(w.ids.bea).done).toBe(0);
    expect(cohort.average).toBeGreaterThanOrEqual(0);
    const mod = await Module.findById(w.mod._id).lean();
    const note = "note:" + mod.notes.at(-1).url.slice(-24);
    const count = await moduleDone(id(w.mod), [w.ids.lee, w.ids.bea]);
    expect(count(note)).toBe(1);
    expect(count(`video:${mod.videos.at(-1)._id}`)).toBe(0);
    // The staff view of one student matches what the student sees.
    expect((await learningPath({ id: w.ids.lee, institutionId: w.institutionId })).done).toBe(1);
  });
});

describe("messages, office hours and search", () => {
  const settle = async () => {
    const { User, Cohort } = await import("@/lib/models");
    await User.updateMany({ _id: { $in: [w.ids.sam, w.ids.lee] } }, { cohortId: w.alpha._id, status: "ACTIVE" });
    await User.updateOne({ _id: w.ids.bea }, { cohortId: w.beta._id, status: "ACTIVE" });
    await Cohort.updateOne({ _id: w.alpha._id }, { instructorIds: [w.ids.teacher] });
    await Cohort.updateOne({ _id: w.beta._id }, { instructorIds: [w.ids.betaTeacher] });
  };

  it("keeps a conversation between one student and their own instructor", async () => {
    await settle();
    const { GET, POST } = await import("@/app/api/messages/route");
    const one = (await import("@/app/api/messages/[id]/route")).GET;
    // A student may write to their instructor, not to another cohort's instructor or a classmate.
    expect((await call(POST, { as: w.tokens.sam, body: { to: w.ids.teacher, body: "I am stuck on recursion" } })).status).toBe(201);
    expect((await call(POST, { as: w.tokens.sam, body: { to: w.ids.betaTeacher, body: "Hello" } })).status).toBe(403);
    expect((await call(POST, { as: w.tokens.sam, body: { to: w.ids.lee, body: "Hello" } })).status).toBe(403);
    expect((await call(POST, { as: w.tokens.teacher, body: { to: w.ids.bea, body: "Hello" } })).status).toBe(403);
    expect((await call(POST, { as: w.tokens.sam, body: { to: w.ids.teacher, body: "   " } })).status).toBe(400);
    // The instructor sees it as unread, reads it, and replies.
    const inbox = (await call(GET, { as: w.tokens.teacher })).data;
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({ id: w.ids.sam, unread: 1, last: "I am stuck on recursion", lastMine: false });
    const opened = (await call(one, { as: w.tokens.teacher, id: w.ids.sam })).data;
    expect(opened.notes.map((n: { body: string; mine: boolean }) => [n.body, n.mine])).toEqual([["I am stuck on recursion", false]]);
    expect((await call(GET, { as: w.tokens.teacher })).data[0].unread).toBe(0);
    expect((await call(POST, { as: w.tokens.teacher, body: { to: w.ids.sam, body: "Draw the call tree first" } })).status).toBe(201);
    expect((await call(GET, { as: w.tokens.sam })).data[0]).toMatchObject({ id: w.ids.teacher, unread: 1, lastMine: false });
    // Nobody else can open it: not a classmate, not the other cohort's instructor.
    expect((await call(one, { as: w.tokens.lee, id: w.ids.sam })).status).toBe(403);
    expect((await call(one, { as: w.tokens.betaTeacher, id: w.ids.sam })).status).toBe(403);
    expect((await call(GET, { as: w.tokens.lee })).data).toHaveLength(0);
    // The student was told once, not once per message.
    const { Notification } = await import("@/lib/models");
    await call(POST, { as: w.tokens.teacher, body: { to: w.ids.sam, body: "Then write the base case" } });
    expect(await Notification.countDocuments({ userId: w.ids.sam, type: "MESSAGE" })).toBe(1);
  });

  it("gives an open conversation only what is new, and keeps the bell count current", async () => {
    await settle();
    const { POST } = await import("@/app/api/messages/route");
    const one = (await import("@/app/api/messages/[id]/route")).GET;
    const live = (await import("@/app/api/live/route")).GET;
    const { Notification } = await import("@/lib/models");
    // The student has the conversation open and has seen everything so far.
    const seen = (await call(one, { as: w.tokens.sam, id: w.ids.teacher })).data.notes;
    const since = seen.at(-1).at;
    // Opening it also dealt with the "sent you a message" notice.
    expect(await Notification.countDocuments({ userId: w.ids.sam, type: "MESSAGE", readAt: null })).toBe(0);
    expect((await call(one, { as: w.tokens.sam, id: w.ids.teacher, query: { since } })).data.notes).toHaveLength(0);
    const before = (await call(live, { as: w.tokens.sam })).data;
    const sent = await call(POST, { as: w.tokens.teacher, body: { to: w.ids.sam, body: "Did the base case work?" } });
    expect(sent.data.at).toEqual(expect.any(String));
    // A page that is open elsewhere learns about it from the counts.
    const after = (await call(live, { as: w.tokens.sam })).data;
    expect(after.messages).toBe(before.messages + 1);
    expect(after.unread).toBe(before.unread + 1);
    expect(after.latest).toMatchObject({ link: `/messages/${w.ids.teacher}` });
    // The open conversation gets just the new note, and reading it clears both counts again.
    const fresh = (await call(one, { as: w.tokens.sam, id: w.ids.teacher, query: { since } })).data.notes;
    expect(fresh.map((n: { body: string }) => n.body)).toEqual(["Did the base case work?"]);
    expect((await call(live, { as: w.tokens.sam })).data).toMatchObject({ messages: before.messages, unread: before.unread });
    expect((await call(live, {})).status).toBe(401);
  });

  it("lets staff turn messages and office hours off for one cohort", async () => {
    await settle();
    const cohort = (await import("@/app/api/cohorts/[id]/route")).PATCH;
    const messages = await import("@/app/api/messages/route");
    const one = (await import("@/app/api/messages/[id]/route")).GET;
    const office = await import("@/app/api/office-hours/route");
    const slot = await import("@/app/api/office-hours/[id]/route");
    const { Cohort, OfficeSlot } = await import("@/lib/models");
    const alpha = String(w.alpha._id);
    const flip = (as: string, body: object) => call(cohort as never, { as, id: alpha, method: "PATCH", body });
    await call(messages.POST, { as: w.tokens.sam, body: { to: w.ids.teacher, body: "Before the switch" } });
    const startsAt = new Date(Date.now() + 80 * 3_600_000).toISOString();
    await call(office.POST, { as: w.tokens.teacher, body: { startsAt, minutes: 15, count: 1 } });
    const free = async () => (await call(office.GET, { as: w.tokens.sam })).data.filter((s: { startsAt: string }) => s.startsAt === startsAt);
    expect(await free()).toHaveLength(1);
    // Students and another cohort's instructor cannot flip the switches; the cohort's own instructor can.
    expect((await flip(w.tokens.sam, { messagesOff: true })).status).toBe(403);
    expect((await flip(w.tokens.betaTeacher, { messagesOff: true })).status).toBe(403);
    expect((await flip(w.tokens.teacher, { messagesOff: true, officeHoursOff: true })).status).toBe(200);
    // Messages: closed in both directions, and nothing is left in either list.
    expect((await call(messages.POST, { as: w.tokens.sam, body: { to: w.ids.teacher, body: "Hello?" } })).status).toBe(403);
    expect((await call(messages.POST, { as: w.tokens.teacher, body: { to: w.ids.sam, body: "Hello?" } })).status).toBe(403);
    expect((await call(one, { as: w.tokens.sam, id: w.ids.teacher })).status).toBe(403);
    expect((await call(messages.GET, { as: w.tokens.sam })).data).toHaveLength(0);
    expect((await call(messages.GET, { as: w.tokens.teacher })).data.some((t: { id: string }) => t.id === w.ids.sam)).toBe(false);
    // Office hours: no free slots to see, and booking by id is refused.
    const [open] = await OfficeSlot.find({ startsAt: new Date(startsAt) }).lean();
    expect(await free()).toHaveLength(0);
    expect((await call(slot.POST, { as: w.tokens.sam, id: String(open._id), body: {} })).status).toBe(403);
    // The other cohort is untouched.
    expect((await call(messages.POST, { as: w.tokens.bea, body: { to: w.ids.betaTeacher, body: "Still works" } })).status).toBe(201);
    // Switching back on restores both, with the earlier conversation intact.
    expect((await flip(w.tokens.admin, { messagesOff: false, officeHoursOff: false })).status).toBe(200);
    expect((await call(one, { as: w.tokens.sam, id: w.ids.teacher })).data.notes.some((n: { body: string }) => n.body === "Before the switch")).toBe(true);
    expect(await free()).toHaveLength(1);
    await OfficeSlot.deleteOne({ _id: open._id });
    expect(await Cohort.countDocuments({ _id: alpha, messagesOff: true })).toBe(0);
  });

  it("shows the other person as typing for a few seconds, and stops when they send", async () => {
    await settle();
    const { POST } = await import("@/app/api/messages/route");
    const one = (await import("@/app/api/messages/[id]/route")).GET;
    const typing = (await import("@/app/api/messages/[id]/typing/route")).POST;
    const { Typing } = await import("@/lib/models");
    const seen = async () => (await call(one, { as: w.tokens.teacher, id: w.ids.sam, query: { since: new Date().toISOString() } })).data.typing;
    expect(await seen()).toBe(false);
    expect((await call(typing, { as: w.tokens.sam, id: w.ids.teacher })).status).toBe(200);
    expect(await seen()).toBe(true);
    // Only the person being written to sees it, and only people who may talk can signal it.
    expect((await call(one, { as: w.tokens.sam, id: w.ids.teacher })).data.typing).toBe(false);
    expect((await call(typing, { as: w.tokens.sam, id: w.ids.betaTeacher })).status).toBe(403);
    // A signal that is not repeated goes stale.
    await Typing.updateOne({ fromId: w.ids.sam, toId: w.ids.teacher }, { at: new Date(Date.now() - 10_000) });
    expect(await seen()).toBe(false);
    // Sending the message ends it at once.
    await call(typing, { as: w.tokens.sam, id: w.ids.teacher });
    await call(POST, { as: w.tokens.sam, body: { to: w.ids.teacher, body: "Sent while typing" } });
    expect(await seen()).toBe(false);
  });

  it("tells the sender when a message was delivered and when it was read", async () => {
    await settle();
    const { POST } = await import("@/app/api/messages/route");
    const one = (await import("@/app/api/messages/[id]/route")).GET;
    const live = (await import("@/app/api/live/route")).GET;
    const sent = (await call(POST, { as: w.tokens.sam, body: { to: w.ids.teacher, body: "It worked, thank you" } })).data;
    const marks = async () => (await call(one, { as: w.tokens.sam, id: w.ids.teacher, query: { since: sent.at } })).data.marks;
    // Sent only: the instructor has not been online since.
    expect((await marks()).deliveredTo < sent.at || (await marks()).deliveredTo === null).toBe(true);
    // Any page of theirs checking for news counts as delivered, but not as read.
    await call(live, { as: w.tokens.teacher });
    expect(await marks()).toMatchObject({ deliveredTo: sent.at });
    expect((await marks()).readTo).not.toBe(sent.at);
    // Opening the conversation is what marks it read.
    await call(one, { as: w.tokens.teacher, id: w.ids.sam });
    expect(await marks()).toEqual({ deliveredTo: sent.at, readTo: sent.at });
  });

  it("lets a student book one free slot, and only with their own instructor", async () => {
    await settle();
    const { GET, POST } = await import("@/app/api/office-hours/route");
    const slot = await import("@/app/api/office-hours/[id]/route");
    const startsAt = new Date(Date.now() + 26 * 3_600_000).toISOString();
    expect((await call(POST, { as: w.tokens.sam, body: { startsAt, minutes: 20, count: 2 } })).status).toBe(403);
    expect((await call(POST, { as: w.tokens.teacher, body: { startsAt: new Date(Date.now() - 3_600_000).toISOString(), minutes: 20, count: 1 } })).status).toBe(400);
    expect((await call(POST, { as: w.tokens.teacher, body: { startsAt, minutes: 20, count: 2, location: "Room 4" } })).status).toBe(201);
    // Overlapping what is already open is refused.
    expect((await call(POST, { as: w.tokens.teacher, body: { startsAt: new Date(Date.parse(startsAt) + 10 * 60_000).toISOString(), minutes: 20, count: 1 } })).status).toBe(409);
    const free = (await call(GET, { as: w.tokens.sam })).data;
    expect(free).toHaveLength(2);
    expect((await call(GET, { as: w.tokens.bea })).data).toHaveLength(0);
    expect((await call(slot.POST, { as: w.tokens.bea, id: free[0].id, body: {} })).status).toBe(403);
    expect((await call(slot.POST, { as: w.tokens.sam, id: free[0].id, body: { topic: "Recursion" } })).status).toBe(200);
    // Taken slots cannot be taken again, and one student holds one slot per instructor.
    expect((await call(slot.POST, { as: w.tokens.lee, id: free[0].id, body: {} })).status).toBe(409);
    expect((await call(slot.POST, { as: w.tokens.sam, id: free[1].id, body: {} })).status).toBe(409);
    // Lee no longer sees the taken slot; the instructor sees who booked and why.
    expect((await call(GET, { as: w.tokens.lee })).data.map((s: { id: string }) => s.id)).toEqual([free[1].id]);
    expect((await call(GET, { as: w.tokens.teacher })).data.find((s: { id: string }) => s.id === free[0].id)).toMatchObject({ student: "Sam Student", topic: "Recursion" });
    // Only the student who booked can give it back; then it is free again.
    expect((await call(slot.DELETE, { as: w.tokens.lee, id: free[0].id, method: "DELETE" })).status).toBe(403);
    expect((await call(slot.DELETE, { as: w.tokens.sam, id: free[0].id, method: "DELETE" })).status).toBe(200);
    expect((await call(GET, { as: w.tokens.lee })).data).toHaveLength(2);
    // Another instructor cannot remove it; its owner can.
    expect((await call(slot.DELETE, { as: w.tokens.betaTeacher, id: free[0].id, method: "DELETE" })).status).toBe(403);
    expect((await call(slot.DELETE, { as: w.tokens.teacher, id: free[0].id, method: "DELETE" })).status).toBe(200);
    expect((await call(GET, { as: w.tokens.teacher })).data).toHaveLength(1);
  });

  it("gives the booked student a Join link from the instructor's meeting room", async () => {
    await settle();
    const account = (await import("@/app/api/account/route")).PATCH;
    const { GET, POST } = await import("@/app/api/office-hours/route");
    const slot = await import("@/app/api/office-hours/[id]/route");
    const { OfficeSlot, User } = await import("@/lib/models");
    // Only a secure link is accepted, and a student cannot set one.
    expect((await call(account as never, { as: w.tokens.teacher, method: "PATCH", body: { meetLink: "meet.google.com/abc" } })).status).toBe(400);
    expect((await call(account as never, { as: w.tokens.teacher, method: "PATCH", body: { meetLink: "javascript:alert(1)" } })).status).toBe(400);
    expect((await call(account as never, { as: w.tokens.teacher, method: "PATCH", body: { meetLink: "https://meet.google.com/abc-defg-hij" } })).status).toBe(200);
    await call(account as never, { as: w.tokens.sam, method: "PATCH", body: { meetLink: "https://example.com/room" } });
    expect((await User.findById(w.ids.sam).lean() as { meetLink?: string }).meetLink).toBeFalsy();
    const startsAt = new Date(Date.now() + 50 * 3_600_000).toISOString();
    expect((await call(POST, { as: w.tokens.teacher, body: { startsAt, minutes: 15, count: 2 } })).status).toBe(201);
    const mine = (list: { id: string; startsAt: string; join?: string }[]) => list.filter(s => Date.parse(s.startsAt) >= Date.parse(startsAt));
    // A free slot does not hand the link to students; the instructor sees it.
    const [first, second] = mine((await call(GET, { as: w.tokens.sam })).data);
    expect(first.join).toBeUndefined();
    expect(mine((await call(GET, { as: w.tokens.teacher })).data)[0].join).toBe("https://meet.google.com/abc-defg-hij");
    expect((await call(slot.POST, { as: w.tokens.sam, id: first.id, body: {} })).status).toBe(200);
    expect(mine((await call(GET, { as: w.tokens.sam })).data)[0].join).toBe("https://meet.google.com/abc-defg-hij");
    // A link typed on the slot itself wins over the profile.
    await OfficeSlot.updateOne({ _id: second.id }, { location: "https://zoom.us/j/123" });
    expect(mine((await call(GET, { as: w.tokens.teacher })).data)[1].join).toBe("https://zoom.us/j/123");
    await OfficeSlot.deleteMany({ _id: { $in: [first.id, second.id] } });
  });

  it("searches only what the person is allowed to see", async () => {
    await settle();
    const { GET } = await import("@/app/api/search/route");
    const find = async (token: string, q: string) => (await call(GET, { as: token, query: { q } })).data as { label: string; hits: { title: string }[] }[];
    const titles = (groups: { hits: { title: string }[] }[]) => groups.flatMap(g => g.hits.map(h => h.title));
    expect(await find(w.tokens.sam, "a")).toEqual([]);
    // A student finds their own cohort's work, never another cohort's.
    expect(titles(await find(w.tokens.sam, "array"))).toContain("Array basics");
    expect(titles(await find(w.tokens.sam, "beta"))).not.toContain("Beta work");
    expect(titles(await find(w.tokens.sam, "beta"))).not.toContain("Beta class");
    expect(titles(await find(w.tokens.bea, "beta"))).toEqual(expect.arrayContaining(["Beta work", "Beta class"]));
    // People are for staff only, and an instructor finds only their own students.
    expect((await find(w.tokens.sam, "student")).some(g => g.label === "People")).toBe(false);
    const forTeacher = titles((await find(w.tokens.teacher, "student")).filter(g => g.label === "People"));
    expect(forTeacher).toContain("Sam Student");
    expect(forTeacher).not.toContain("Bea Student");
    expect(titles((await find(w.tokens.admin, "student")).filter(g => g.label === "People"))).toContain("Bea Student");
    // Another institution's admin finds nothing here, and odd characters are taken literally.
    expect(await find(w.tokens.outsider, "array")).toEqual([]);
    expect((await call(GET, { as: w.tokens.sam, query: { q: ".*(" } })).status).toBe(200);
  });
});

describe("email reminders choice", () => {
  it("emails cohort-wide notices only to people who said yes, and personal ones regardless", async () => {
    const { outbox } = await import("@/lib/mail");
    const { notify } = await import("@/lib/notify");
    const account = await import("@/app/api/account/route");
    const everyone = Object.values(w.ids);
    expect(everyone.length).toBeGreaterThan(5);
    const { User } = await import("@/lib/models");
    await User.updateMany({}, { $set: { emailNotifications: true, status: "ACTIVE" }, $unset: { emailReminders: 1 } });
    outbox.length = 0;
    await notify(everyone, { type: "ANNOUNCEMENT", title: "Nobody asked for this" });
    expect(outbox).toHaveLength(0);
    expect((await call(account.PATCH as never, { as: w.tokens.lee, method: "PATCH", body: { emailReminders: true } })).status).toBe(200);
    expect((await call(account.PATCH as never, { as: w.tokens.sam, method: "PATCH", body: { emailReminders: false } })).status).toBe(200);
    await notify(everyone, { type: "ANNOUNCEMENT", title: "Lee asked for this" });
    expect(outbox.map(e => e.to)).toEqual(["lee.student@test.dev"]);
    outbox.length = 0;
    await notify([w.ids.sam], { type: "REMINDER", title: "Due soon", bulk: true });
    expect(outbox).toHaveLength(0);
    await notify([w.ids.sam], { type: "EVALUATION", title: "Your solution was approved" });
    expect(outbox.map(e => e.to)).toEqual(["sam.student@test.dev"]);
  });
});

describe("session feedback and problem sheets", () => {
  it("takes one answer per student after a class and shows staff the totals without names", async () => {
    const { User, Session, Attendance, SessionFeedback } = await import("@/lib/models");
    await User.updateMany({ _id: { $in: [w.ids.sam, w.ids.lee, w.ids.fresh] } }, { cohortId: w.alpha._id, status: "ACTIVE" });
    const give = (await import("@/app/api/sessions/[id]/feedback/route")).POST;
    const { feedbackDue, sessionFeedback, feedbackTotals, didNotLand } = await import("@/lib/session-feedback");
    const base = { institutionId: w.alpha.institutionId, cohortId: w.alpha._id, instructorId: w.ids.teacher };
    const hour = 3_600_000;
    const past = await Session.create({ ...base, title: "Recursion trees", startsAt: new Date(Date.now() - 3 * hour), endsAt: new Date(Date.now() - 2 * hour) });
    const future = await Session.create({ ...base, title: "Backtracking", startsAt: new Date(Date.now() + 24 * hour), endsAt: new Date(Date.now() + 25 * hour) });
    const old = await Session.create({ ...base, title: "Long ago", startsAt: new Date(Date.now() - 240 * hour), endsAt: new Date(Date.now() - 239 * hour) });
    const id = String(past._id);
    const sam = { id: w.ids.sam, role: "STUDENT", institutionId: String(w.alpha.institutionId), cohortId: String(w.alpha._id), name: "Sam", email: "s@x" } as never;
    expect(await feedbackDue(sam)).toMatchObject({ id, title: "Recursion trees" });
    // Not before the class ends, not long after, not staff, not another cohort, not a bad value.
    expect((await call(give, { as: w.tokens.sam, id: String(future._id), body: { rating: 3 } })).status).toBe(400);
    expect((await call(give, { as: w.tokens.sam, id: String(old._id), body: { rating: 3 } })).status).toBe(400);
    expect((await call(give, { as: w.tokens.teacher, id, body: { rating: 3 } })).status).toBe(403);
    expect((await call(give, { as: w.tokens.bea, id, body: { rating: 3 } })).status).toBe(404);
    expect((await call(give, { as: w.tokens.sam, id, body: { rating: 5 } })).status).toBe(400);
    // One tap, then a changed mind with a comment: still one answer.
    expect((await call(give, { as: w.tokens.sam, id, body: { rating: 3 } })).status).toBe(200);
    expect((await call(give, { as: w.tokens.sam, id, body: { rating: 1, note: "Lost at the memo step" } })).status).toBe(200);
    expect(await SessionFeedback.countDocuments({ sessionId: id, studentId: w.ids.sam })).toBe(1);
    // Answered, so the home page stops asking about this class.
    expect((await feedbackDue(sam))?.id).not.toBe(id);
    // Someone marked absent is not asked and cannot answer.
    await Attendance.create({ sessionId: id, studentId: w.ids.lee, status: "ABSENT", source: "MANUAL" });
    expect((await call(give, { as: w.tokens.lee, id, body: { rating: 2 } })).status).toBe(403);
    // The instructor corrects the mark, and now they can.
    await Attendance.updateOne({ sessionId: id, studentId: w.ids.lee }, { status: "LATE" });
    expect((await call(give, { as: w.tokens.lee, id, body: { rating: 2 } })).status).toBe(200);
    const seen = await sessionFeedback(id);
    expect(seen.totals).toEqual({ total: 2, clear: 0, partly: 1, lost: 1 });
    expect(seen.notes).toEqual([{ id: expect.any(String), rating: 1, note: "Lost at the memo step" }]);
    expect(JSON.stringify(seen)).not.toContain(w.ids.sam);
    // "Did not land" needs at least three answers with a third of them lost.
    expect(didNotLand((await feedbackTotals([past._id])).get(id))).toBe(false);
    expect(didNotLand({ total: 3, clear: 2, partly: 0, lost: 1 })).toBe(true);
    await Session.deleteMany({ _id: { $in: [past._id, future._id, old._id] } });
    await SessionFeedback.deleteMany({ sessionId: id });
    await Attendance.deleteMany({ sessionId: id });
  });

  it("lets staff build a sheet from pasted lines and students tick through it", async () => {
    const sheets = await import("@/app/api/sheets/route");
    const one = await import("@/app/api/sheets/[id]/route");
    const tick = (await import("@/app/api/sheets/[id]/done/route")).POST;
    const text = "Two Sum | https://leetcode.com/problems/two-sum/ | easy\nhttps://leetcode.com/problems/group-anagrams/\nTrapping Rain Water | hard\n|";
    expect((await call(sheets.POST, { as: w.tokens.sam, body: { title: "Mine", problems: text } })).status).toBe(403);
    const made = await call(sheets.POST, { as: w.tokens.teacher, body: { title: "Amazon arrays", tag: "Amazon", status: "DRAFT", problems: text } });
    expect(made.status).toBe(201);
    expect(made.data).toMatchObject({ added: 3, skipped: 1 });
    const id = made.data.id;
    // A draft is invisible to students.
    expect((await call(sheets.GET, { as: w.tokens.sam })).data).toHaveLength(0);
    expect((await call(one.GET, { as: w.tokens.sam, id })).status).toBe(404);
    expect((await call(one.PATCH as never, { as: w.tokens.sam, id, method: "PATCH", body: { status: "PUBLISHED" } })).status).toBe(403);
    expect((await call(one.PATCH as never, { as: w.tokens.teacher, id, method: "PATCH", body: { status: "PUBLISHED" } })).status).toBe(200);
    const open = (await call(one.GET, { as: w.tokens.sam, id })).data;
    expect(open.problems.map((p: { title: string; difficulty: string }) => [p.title, p.difficulty])).toEqual([["Two Sum", "EASY"], ["Group Anagrams", "MEDIUM"], ["Trapping Rain Water", "HARD"]]);
    // Ticking is the student's own, can be undone, and only works on problems of this sheet.
    const [first, second] = open.problems;
    expect((await call(tick, { as: w.tokens.sam, id, body: { problemId: first.id, done: true } })).status).toBe(200);
    expect((await call(tick, { as: w.tokens.sam, id, body: { problemId: first.id, done: true } })).status).toBe(200);
    expect((await call(tick, { as: w.tokens.sam, id, body: { problemId: second.id, done: true } })).status).toBe(200);
    expect((await call(tick, { as: w.tokens.sam, id, body: { problemId: second.id, done: false } })).status).toBe(200);
    expect((await call(tick, { as: w.tokens.sam, id, body: { problemId: w.ids.sam, done: true } })).status).toBe(404);
    expect((await call(tick, { as: w.tokens.teacher, id, body: { problemId: first.id, done: true } })).status).toBe(403);
    expect((await call(sheets.GET, { as: w.tokens.sam })).data[0]).toMatchObject({ title: "Amazon arrays", total: 3, done: 1, easy: 1, medium: 1, hard: 1 });
    expect((await call(sheets.GET, { as: w.tokens.lee })).data[0].done).toBe(0);
    // Staff see how many solved each problem, and removing a problem drops its ticks.
    const staffView = (await call(one.GET, { as: w.tokens.teacher, id })).data;
    expect(staffView.started).toBe(1);
    expect(staffView.problems[0].solvedBy).toBe(1);
    expect((await call(one.PATCH as never, { as: w.tokens.teacher, id, method: "PATCH", body: { removeProblem: first.id } })).status).toBe(200);
    expect((await call(sheets.GET, { as: w.tokens.sam })).data[0]).toMatchObject({ total: 2, done: 0 });
    expect((await call(one.PATCH as never, { as: w.tokens.teacher, id, method: "PATCH", body: { problems: "   " } })).status).toBe(400);
    expect((await call(one.PATCH as never, { as: w.tokens.teacher, id, method: "PATCH", body: { problems: "Edit Distance | hard" } })).data.added).toBe(1);
    // Another institution cannot reach it, and deleting removes it for everyone.
    expect((await call(one.GET, { as: w.tokens.outsider, id })).status).toBe(404);
    expect((await call(one.DELETE as never, { as: w.tokens.teacher, id, method: "DELETE" })).status).toBe(200);
    expect((await call(sheets.GET, { as: w.tokens.sam })).data).toHaveLength(0);
  });
});

describe("study room", () => {
  it("keeps a private board, times focus blocks on the server and shares only counts", async () => {
    const { StudyFocus, StudyTask, Assignment } = await import("@/lib/models");
    const room = await import("@/app/api/study/route");
    const one = await import("@/app/api/study/[id]/route");
    const focus = await import("@/app/api/study/focus/route");
    const { studyingNow, stopFocus, startFocus } = await import("@/lib/study");
    expect((await call(room.GET, { as: w.tokens.teacher })).status).toBe(403);
    expect((await call(room.POST, { as: w.tokens.sam, body: { kind: "TASK", title: "x" } })).status).toBe(400);
    const own = (await call(room.POST, { as: w.tokens.sam, body: { kind: "TASK", title: "Revise binary search" } })).data;
    expect(own).toMatchObject({ kind: "TASK", status: "TODO", minutes: 0 });
    // An assignment can be picked only from the student's own cohort, and takes its name.
    const theirs = await Assignment.findOne({ cohortId: w.alpha._id }).select("title").lean() as { _id: unknown; title: string } | null;
    const other = await Assignment.findOne({ cohortId: w.beta._id }).select("_id").lean() as { _id: unknown } | null;
    if (theirs) expect((await call(room.POST, { as: w.tokens.sam, body: { kind: "ASSIGNMENT", refId: String(theirs._id) } })).data).toMatchObject({ title: theirs.title, href: `/assignments/${theirs._id}` });
    if (other) expect((await call(room.POST, { as: w.tokens.sam, body: { kind: "ASSIGNMENT", refId: String(other._id) } })).status).toBe(404);
    // Nobody else can see, move or delete the task.
    expect((await call(room.GET, { as: w.tokens.lee })).data.tasks).toHaveLength(0);
    expect((await call(one.PATCH as never, { as: w.tokens.lee, id: own.id, method: "PATCH", body: { status: "DONE" } })).status).toBe(404);
    expect((await call(one.DELETE as never, { as: w.tokens.lee, id: own.id, method: "DELETE" })).status).toBe(404);
    // Only the offered lengths; starting moves the task to Doing.
    expect((await call(focus.POST, { as: w.tokens.sam, body: { taskId: own.id, minutes: 20 } })).status).toBe(400);
    expect((await call(focus.POST, { as: w.tokens.lee, body: { taskId: own.id, minutes: 25 } })).status).toBe(404);
    const began = await call(focus.POST, { as: w.tokens.sam, body: { taskId: own.id, minutes: 25 } });
    expect(began.status).toBe(200);
    const mine = (await call(room.GET, { as: w.tokens.sam })).data;
    expect(mine.tasks.find((t: { id: string }) => t.id === own.id).status).toBe("DOING");
    expect(mine.focus).toMatchObject({ taskId: own.id, minutes: 25 });
    // Others see a number, never a name; you are not counted for yourself.
    expect(mine.counts).toEqual({ TASK: 0, ASSIGNMENT: 0, NOTES: 0 });
    const seen = (await call(room.GET, { as: w.tokens.lee })).data;
    expect(seen.counts).toEqual({ TASK: 1, ASSIGNMENT: 0, NOTES: 0 });
    expect(JSON.stringify(seen)).not.toContain(w.ids.sam);
    const outsider = { id: w.ids.outsider, role: "STUDENT", institutionId: "0".repeat(24) } as never;
    expect(await studyingNow(outsider)).toEqual({ TASK: 0, ASSIGNMENT: 0, NOTES: 0 });
    // Minutes come from the server clock and never exceed the block.
    const sam = { id: w.ids.sam, role: "STUDENT", institutionId: String(w.alpha.institutionId), cohortId: String(w.alpha._id) } as never;
    const t0 = Date.now();
    await startFocus(sam, { taskId: own.id, minutes: 15 }, t0);
    expect(await stopFocus(sam, {}, t0 + 7.5 * 60_000)).toEqual({ minutes: 7 });
    await startFocus(sam, { taskId: own.id, minutes: 15 }, t0);
    expect(await stopFocus(sam, {}, t0 + 90 * 60_000)).toEqual({ minutes: 15 });
    expect((await StudyTask.findById(own.id).lean() as { minutes: number }).minutes).toBe(22);
    // A block that ran out while the tab was closed is credited the next time the board loads.
    await startFocus(sam, { taskId: own.id, minutes: 15 }, Date.now() - 40 * 60_000);
    const back = (await call(room.GET, { as: w.tokens.sam })).data;
    expect(back.focus).toBeNull();
    expect(back.tasks.find((t: { id: string }) => t.id === own.id).minutes).toBe(37);
    expect((await call(focus.DELETE as never, { as: w.tokens.sam, method: "DELETE" })).data).toEqual({ minutes: 0 });
    // Marking the timed task done ends its timer; a block that ran out stops counting.
    await call(focus.POST, { as: w.tokens.sam, body: { taskId: own.id, minutes: 25 } });
    expect((await call(one.PATCH as never, { as: w.tokens.sam, id: own.id, method: "PATCH", body: { status: "DONE" } })).data.status).toBe("DONE");
    expect(await StudyFocus.countDocuments({ userId: w.ids.sam })).toBe(0);
    await call(focus.POST, { as: w.tokens.sam, body: { minutes: 15 } });
    await StudyFocus.updateOne({ userId: w.ids.sam }, { endsAt: new Date(Date.now() - 1000) });
    expect((await call(room.GET, { as: w.tokens.lee })).data.counts.TASK).toBe(0);
    expect((await call(one.DELETE as never, { as: w.tokens.sam, id: own.id, method: "DELETE" })).status).toBe(200);
    await StudyTask.deleteMany({ userId: w.ids.sam });
    await StudyFocus.deleteMany({ userId: w.ids.sam });
  });
});

describe("read-only API for outside systems", () => {
  it("lets an admin create a key that reads only their own institution, until it is revoked", async () => {
    const keys = await import("@/app/api/api-keys/route");
    const students = (await import("@/app/api/v1/students/route")).GET;
    expect((await call(keys.POST, { as: w.tokens.teacher, body: { name: "ERP" } })).status).toBe(403);
    const made = await call(keys.POST, { as: w.tokens.admin, body: { name: "College ERP" } });
    expect(made.status).toBe(201);
    expect(made.data.key).toMatch(/^ck_/);
    // The key is never listed again, only its first characters.
    const listed = await call(keys.GET, { as: w.tokens.admin });
    expect(JSON.stringify(listed.data)).not.toContain(made.data.key);
    expect(listed.data[0].prefix).toBe(made.data.key.slice(0, 9));

    expect((await call(students)).status).toBe(401);
    expect((await call(students, { headers: { authorization: "Bearer ck_notarealkeynotarealkey1234" } })).status).toBe(401);
    // A signed-in session is not a key.
    expect((await call(students, { as: w.tokens.admin })).status).toBe(401);

    const auth = { authorization: `Bearer ${made.data.key}` };
    const list = await call(students, { headers: auth });
    expect(list.status).toBe(200);
    const ids = list.data.data.map((s: { id: string }) => s.id);
    expect(ids).toContain(w.ids.sam);
    expect(ids).not.toContain(w.ids.outsider);
    expect(ids).not.toContain(w.ids.teacher);
    expect(JSON.stringify(list.data)).not.toMatch(/passwordHash|calendarToken/);
    expect(list.data.total).toBe(ids.length);
    const one = await call(students, { headers: { "x-api-key": made.data.key }, query: { limit: "1" } });
    expect(one.data.data).toHaveLength(1);
    expect(one.data.hasMore).toBe(true);
    expect((await call(students, { headers: auth, query: { cohortId: "nope" } })).status).toBe(400);

    for (const name of ["cohorts", "attendance", "submissions", "quiz-attempts"]) {
      const res = await call((await import(`@/app/api/v1/${name}/route`)).GET, { headers: auth });
      expect(res.status, name).toBe(200);
      expect(Array.isArray(res.data.data), name).toBe(true);
    }
    const progress = (await import("@/app/api/v1/progress/route")).GET;
    expect((await call(progress, { headers: auth })).status).toBe(400);
    expect((await call(progress, { headers: auth, query: { cohortId: w.ids.outsider } })).status).toBe(404);
    const summary = await call(progress, { headers: auth, query: { cohortId: id(w.alpha) } });
    expect(summary.status).toBe(200);
    expect(summary.data.data[0]).toHaveProperty("attendancePercent");
    expect(summary.data.data[0]).toHaveProperty("modulesCompleted");

    const revoke = (await import("@/app/api/api-keys/[id]/route")).DELETE;
    expect((await call(revoke, { as: w.tokens.teacher, id: made.data.id, method: "DELETE" })).status).toBe(403);
    expect((await call(revoke, { as: w.tokens.admin, id: made.data.id, method: "DELETE" })).status).toBe(200);
    expect((await call(students, { headers: auth })).status).toBe(401);
  });
});

describe("deleting cohorts and people", () => {
  it("lets only an admin delete, and never an admin account or themselves", async () => {
    const people = (await import("@/app/api/people/[id]/route")).DELETE;
    const cohorts = (await import("@/app/api/cohorts/[id]/route")).DELETE;
    expect((await call(people, { as: w.tokens.teacher, id: w.ids.bea, method: "DELETE" })).status).toBe(403);
    expect((await call(cohorts, { as: w.tokens.teacher, id: id(w.beta), method: "DELETE" })).status).toBe(403);
    expect((await call(people, { as: w.tokens.admin, id: w.ids.admin, method: "DELETE" })).status).toBe(400);
    expect((await call(people, { as: w.tokens.admin, id: w.ids.outsider, method: "DELETE" })).status).toBe(404);
  });

  it("removes a student together with everything they did", async () => {
    const { User, Submission, Attendance, Activity, LearnDone, Notification } = await import("@/lib/models");
    const people = (await import("@/app/api/people/[id]/route")).DELETE;
    const lee = w.ids.lee;
    expect(await Submission.countDocuments({ studentId: lee }) + await LearnDone.countDocuments({ userId: lee })).toBeGreaterThan(0);
    const others = await Submission.countDocuments({ studentId: { $ne: lee } });
    const res = await call(people, { as: w.tokens.admin, id: lee, method: "DELETE" });
    expect(res.data).toEqual({ deleted: true, role: "STUDENT" });
    expect(await User.findById(lee)).toBeNull();
    for (const [model, field] of [[Submission, "studentId"], [Attendance, "studentId"], [Activity, "userId"], [LearnDone, "userId"], [Notification, "userId"]] as const) {
      expect(await model.countDocuments({ [field]: lee })).toBe(0);
    }
    expect(await Submission.countDocuments({ studentId: { $ne: lee } })).toBe(others);
    // Their session stops working at once.
    expect((await call((await import("@/app/api/modules/route")).GET, { as: w.tokens.lee })).status).toBe(401);
  });

  it("hands an instructor's work over instead of deleting it", async () => {
    const { User, Cohort, Session } = await import("@/lib/models");
    const people = (await import("@/app/api/people/[id]/route")).DELETE;
    const teacher = w.ids.betaTeacher;
    const cohort = await Cohort.create({ name: "Handover", code: "HAND", institutionId: w.institutionId, courseId: w.alpha.courseId, instructorIds: [teacher] });
    await Session.create({ institutionId: w.institutionId, cohortId: cohort._id, instructorId: teacher, title: "Handover session", startsAt: hours(48), endsAt: hours(49) });
    const sessions = await Session.countDocuments({ institutionId: w.institutionId });
    expect((await call(people, { as: w.tokens.admin, id: teacher, method: "DELETE" })).data).toEqual({ deleted: true, role: "INSTRUCTOR" });
    expect(await User.findById(teacher)).toBeNull();
    expect(await Session.countDocuments({ institutionId: w.institutionId })).toBe(sessions);
    expect(await Session.countDocuments({ instructorId: teacher })).toBe(0);
    expect(String((await Session.findOne({ title: "Handover session" }).lean()).instructorId)).toBe(w.ids.admin);
    expect(await Cohort.countDocuments({ instructorIds: teacher })).toBe(0);
  });

  it("removes a cohort and its work but keeps the people", async () => {
    const { User, Cohort, Session, Assignment, Submission } = await import("@/lib/models");
    const cohorts = (await import("@/app/api/cohorts/[id]/route")).DELETE;
    const alpha = id(w.alpha);
    const students = await User.find({ cohortId: alpha, role: "STUDENT" }).distinct("_id");
    expect(students.length).toBeGreaterThan(0);
    const elsewhere = await Session.countDocuments({ cohortId: { $ne: alpha } });
    const res = await call(cohorts, { as: w.tokens.admin, id: alpha, method: "DELETE" });
    expect(res.data).toMatchObject({ deleted: true, students: students.length });
    expect(await Cohort.findById(alpha)).toBeNull();
    for (const model of [Session, Assignment, Submission]) expect(await model.countDocuments({ cohortId: alpha })).toBe(0);
    expect(await Session.countDocuments({ cohortId: { $ne: alpha } })).toBe(elsewhere);
    expect(await User.countDocuments({ _id: { $in: students } })).toBe(students.length);
    expect(await User.countDocuments({ cohortId: alpha })).toBe(0);
    // A student left without a cohort is back at the join screen.
    expect((await call((await import("@/app/api/modules/route")).GET, { as: await (await import("@/lib/auth")).createToken(String(students[0])) })).status).toBe(403);
    expect((await call(cohorts, { as: w.tokens.admin, id: alpha, method: "DELETE" })).status).toBe(404);
  });
});
