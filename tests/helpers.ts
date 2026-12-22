import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import { NextRequest } from "next/server";

/** Points the app at a separate database so tests never touch real data. Call before importing any route. */
export function pointAtTestDatabase() {
  let uri = process.env.TEST_MONGODB_URI;
  if (!uri) {
    const file = path.resolve(__dirname, "../.env.local");
    const base = process.env.MONGODB_URI ?? (fs.existsSync(file) ? fs.readFileSync(file, "utf8").match(/^MONGODB_URI=(.+)$/m)?.[1]?.trim() : undefined);
    if (!base) throw new Error("Set TEST_MONGODB_URI or MONGODB_URI to run the route tests");
    const url = new URL(base);
    url.pathname = "/cohortly_test";
    // Never run tests on a hosted cluster by accident: when the app points at one, use the local Docker database instead.
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && url.protocol === "mongodb:";
    uri = local ? url.toString() : "mongodb://cohortly:cohortly-dev-password@127.0.0.1:27017/cohortly_test?authSource=admin";
  }
  if (!/test/i.test(new URL(uri).pathname)) throw new Error("The test database name must contain 'test'");
  process.env.MONGODB_URI = uri;
  process.env.JWT_SECRET = "test-secret-test-secret-test-secret-1234";
  process.env.SCHEDULER = "off";
  // Tests must never send real email, whatever the developer has in their environment.
  delete process.env.RESEND_API_KEY;
  delete process.env.SMTP_URL;
  delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  delete process.env.VAPID_PRIVATE_KEY;
  delete process.env.CRON_SECRET;
}

type Handler<C> = (req: NextRequest, ctx: C) => Promise<Response>;
type Options = { as?: string; body?: unknown; query?: Record<string, string>; id?: string; params?: Record<string, string>; method?: string; headers?: Record<string, string> };

/** Calls a route handler the way Next does and returns the status and parsed body. */
export async function call<C>(handler: Handler<C>, { as, body, query, id, params, method, headers: extra }: Options = {}) {
  const url = new URL("http://localhost/api/test");
  for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, value);
  const headers: Record<string, string> = { ...extra };
  if (as) headers.cookie = `cohortly_session=${as}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  const req = new NextRequest(url, { method: method ?? (body !== undefined ? "POST" : "GET"), headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const res = await handler(req, { params: Promise.resolve(params ?? { id: id ?? "" }) } as C);
  const text = await res.text();
  let data: any = text; // eslint-disable-line @typescript-eslint/no-explicit-any
  try { data = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, data, headers: res.headers };
}

export async function resetDatabase() {
  const { connectDb } = await import("@/lib/db");
  await connectDb();
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map(model => model.syncIndexes()));
}

const HOUR = 3_600_000;
export const hours = (n: number) => new Date(Date.now() + n * HOUR);

/** Two cohorts in one institution, plus a second institution, so scoping can be checked from every side. */
export async function seedWorld() {
  const { Assignment, Cohort, Institution, Module, Session, User } = await import("@/lib/models");
  const { createToken } = await import("@/lib/auth");
  const institution = await Institution.create({ name: "Test School", slug: "test-school" });
  const other = await Institution.create({ name: "Other School", slug: "other-school" });
  const institutionId = institution._id;
  const [alpha, beta] = await Cohort.create([
    { institutionId, name: "Alpha", code: "ALPHA", startDate: hours(-24 * 30), endDate: hours(24 * 90), status: "ACTIVE" },
    { institutionId, name: "Beta", code: "BETA", startDate: hours(-24 * 30), endDate: hours(24 * 90), status: "ACTIVE" },
  ]);
  const person = (name: string, role: string, extra: Record<string, unknown> = {}) =>
    User.create({ institutionId, name, email: `${name.toLowerCase().replace(/\W+/g, ".")}@test.dev`, role, passwordHash: "x", status: "ACTIVE", enrollmentDate: role === "STUDENT" ? hours(-24 * 60) : undefined, ...extra });
  const admin = await person("Ada Admin", "ADMIN");
  const teacher = await person("Tara Teacher", "INSTRUCTOR", { cohortId: alpha._id });
  const betaTeacher = await person("Bo Teacher", "INSTRUCTOR", { cohortId: beta._id });
  const sam = await person("Sam Student", "STUDENT", { cohortId: alpha._id });
  const lee = await person("Lee Student", "STUDENT", { cohortId: alpha._id });
  const bea = await person("Bea Student", "STUDENT", { cohortId: beta._id });
  const fresh = await person("New Student", "STUDENT", { cohortId: alpha._id, mustChangePassword: true });
  const outsider = await User.create({ institutionId: other._id, name: "Olga Outsider", email: "olga@other.dev", role: "ADMIN", passwordHash: "x", status: "ACTIVE" });
  await Cohort.updateOne({ _id: alpha._id }, { instructorIds: [teacher._id] });
  await Cohort.updateOne({ _id: beta._id }, { instructorIds: [betaTeacher._id] });
  const mod = await Module.create({ institutionId, name: "Arrays", order: 1, minimumVerified: 1 });
  const problems = [{ title: "Two Sum", difficulty: "EASY", points: 10 }, { title: "Three Sum", difficulty: "MEDIUM", points: 20 }];
  const assignment = await Assignment.create({ institutionId, cohortId: alpha._id, moduleId: mod._id, title: "Array basics", deadline: hours(48), problems });
  const overdue = await Assignment.create({ institutionId, cohortId: alpha._id, moduleId: mod._id, title: "Overdue work", deadline: hours(-24), problems });
  const betaAssignment = await Assignment.create({ institutionId, cohortId: beta._id, moduleId: mod._id, title: "Beta work", deadline: hours(48), problems });
  const session = (cohortId: unknown, instructorId: unknown, title: string, from: number) =>
    Session.create({ institutionId, cohortId, instructorId, title, startsAt: hours(from), endsAt: hours(from + 1.5), status: "SCHEDULED" });
  const upcoming = await session(alpha._id, teacher._id, "Upcoming class", 30);
  const past = await session(alpha._id, teacher._id, "Past class", -30);
  const betaSession = await session(beta._id, betaTeacher._id, "Beta class", 30);
  const users = { admin, teacher, betaTeacher, sam, lee, bea, fresh, outsider };
  const tokens = Object.fromEntries(await Promise.all(Object.entries(users).map(async ([key, user]) => [key, await createToken(String(user._id))]))) as Record<keyof typeof users, string>;
  const ids = Object.fromEntries(Object.entries(users).map(([key, user]) => [key, String(user._id)])) as Record<keyof typeof users, string>;
  return { institutionId: String(institutionId), alpha, beta, mod, assignment, overdue, betaAssignment, upcoming, past, betaSession, tokens, ids };
}

export const CODE = "def two_sum(nums, target):\n    seen = {}\n    for i, n in enumerate(nums):\n        if target - n in seen:\n            return [seen[target - n], i]\n        seen[n] = i\n";
