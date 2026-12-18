import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { sessionCookieOptions, setSessionCookie } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { User } from "@/lib/models";
import { googleConfig, googleEmail } from "@/lib/google";

const OAUTH_COOKIE = "cohortly_oauth";
const same = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function GET(req: NextRequest) {
  const fail = (reason: string) => {
    const res = NextResponse.redirect(new URL(`/login?error=${reason}`, req.url));
    res.cookies.set(OAUTH_COOKIE, "", { ...sessionCookieOptions(), expires: new Date(0) });
    return res;
  };
  const config = googleConfig();
  if (!config) return fail("google_unavailable");
  const [state, nonce] = (req.cookies.get(OAUTH_COOKIE)?.value ?? "").split(".");
  const code = req.nextUrl.searchParams.get("code");
  const returned = req.nextUrl.searchParams.get("state") ?? "";
  if (!code || !state || !nonce || !same(state, returned)) return fail("google_failed");

  try {
    const email = await googleEmail(config, code, nonce);
    if (!email) return fail("google_failed");
    await connectDb();
    // Accounts are created by the institution; Google sign-in never creates one.
    const user = await User.findOne({ email, status: "ACTIVE" }).select("_id").lean();
    if (!user) return fail("google_no_account");
    const res = NextResponse.redirect(new URL("/dashboard", req.url));
    res.cookies.set(OAUTH_COOKIE, "", { ...sessionCookieOptions(), expires: new Date(0) });
    await setSessionCookie(res, String(user._id));
    return res;
  } catch (error) {
    console.error("Google sign-in failed", error);
    return fail("google_failed");
  }
}
