import { cache } from "react";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { connectDb } from "./db";
import { User } from "./models";
import type { Role } from "./models";
import { derivedKey } from "./secrets";
import { HttpError, forbidden, unauthenticated } from "./http";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  institutionId: string;
  cohortId?: string;
  mustChangePassword: boolean;
};

export const SESSION_COOKIE = "cohortly_session";
const SESSION_SECONDS = 60 * 60 * 24 * 7;
export const sessionCookieOptions = () => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
});

const key = () => derivedKey("session-jwt");

/** The token only identifies the user; role, cohort and status are read from the database on every request. */
export async function createToken(userId: string) {
  return new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject(userId).setIssuedAt().setExpirationTime(`${SESSION_SECONDS}s`).sign(key());
}

export async function setSessionCookie(res: { cookies: { set: (name: string, value: string, options: object) => unknown } }, userId: string) {
  res.cookies.set(SESSION_COOKIE, await createToken(userId), { ...sessionCookieOptions(), maxAge: SESSION_SECONDS });
}

async function loadUser(token?: string): Promise<SessionUser | null> {
  if (!token) return null;
  let sub: string | undefined;
  let iat: number | undefined;
  try {
    ({ sub, iat } = (await jwtVerify(token, key(), { algorithms: ["HS256"] })).payload);
  } catch {
    return null;
  }
  if (!sub || !/^[a-f\d]{24}$/i.test(sub)) return null;
  await connectDb();
  const user = await User.findOne({ _id: sub, status: "ACTIVE" }).lean();
  if (!user) return null;
  // Sessions issued before the last password change are no longer valid.
  if (user.passwordChangedAt && (iat ?? 0) * 1000 < new Date(user.passwordChangedAt).getTime()) return null;
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role as Role,
    institutionId: String(user.institutionId),
    cohortId: user.cohortId ? String(user.cohortId) : undefined,
    mustChangePassword: Boolean(user.mustChangePassword),
  };
}

/** The signed-in user for server components. Deduplicated per render. */
export const currentUser = cache(async () => loadUser((await cookies()).get(SESSION_COOKIE)?.value));

export async function requestUser(req: NextRequest) {
  return loadUser(req.cookies.get(SESSION_COOKIE)?.value);
}

/** The signed-in user for route handlers. Throws 401/403 instead of returning null. */
export async function requireUser(req: NextRequest, roles?: Role[], options: { allowPasswordChange?: boolean; allowNoCohort?: boolean } = {}) {
  const user = await requestUser(req);
  if (!user) throw unauthenticated();
  if (user.mustChangePassword && !options.allowPasswordChange) {
    throw new HttpError(403, "Change your temporary password before continuing");
  }
  if (roles && !roles.includes(user.role)) throw forbidden();
  // A student belongs to the platform only through a cohort: until staff let them into one, nothing else is open.
  if (user.role === "STUDENT" && !user.cohortId && !options.allowNoCohort) throw new HttpError(403, "Join a cohort to continue");
  return user;
}
