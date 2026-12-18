import bcrypt from "bcryptjs";
import { NextResponse, after } from "next/server";
import { connectDb } from "@/lib/db";
import { User } from "@/lib/models";
import { setSessionCookie } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { loginSchema } from "@/lib/validation";
import { HttpError, route } from "@/lib/http";
import { createLimiter } from "@/lib/rate-limit";

// Five failed attempts per address and account in fifteen minutes.
const limiter = createLimiter(5, 15 * 60_000);
// Compared against when the account does not exist, so response time does not reveal which emails are registered.
// Made on first need rather than when the file loads: hashing at load time delayed the very first sign-in.
let dummyHash: Promise<string> | undefined;

export const POST = route(async req => {
  const input = loginSchema.parse(await req.json());
  const email = input.email.toLowerCase();
  const address = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const key = `${address}|${email}`;
  limiter.check(key);

  await connectDb();
  const user = await User.findOne({ email, status: "ACTIVE" }).select("+passwordHash");
  const valid = await bcrypt.compare(input.password, user?.passwordHash ?? await (dummyHash ??= bcrypt.hash("no-such-account", 12)));
  if (!user || !valid) {
    limiter.fail(key);
    throw new HttpError(401, "Email or password is incorrect");
  }
  limiter.reset(key);

  const res = NextResponse.json({
    user: { id: String(user._id), name: user.name, email: user.email, role: user.role },
    mustChangePassword: Boolean(user.mustChangePassword),
  });
  await setSessionCookie(res, String(user._id));
  // Recorded after the response is sent, so sign-in does not wait for it.
  after(() => logActivity({ id: String(user._id), institutionId: String(user.institutionId), cohortId: user.cohortId ? String(user.cohortId) : null, role: user.role }, { type: "LOGIN", quietMinutes: 5 }));
  return res;
});
