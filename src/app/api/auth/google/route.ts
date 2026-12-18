import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { sessionCookieOptions } from "@/lib/auth";
import { googleAuthUrl, googleConfig } from "@/lib/google";

const OAUTH_COOKIE = "cohortly_oauth";

export async function GET(req: NextRequest) {
  const config = googleConfig();
  if (!config) return NextResponse.redirect(new URL("/login?error=google_unavailable", req.url));
  const state = crypto.randomBytes(24).toString("base64url");
  const nonce = crypto.randomBytes(24).toString("base64url");
  const res = NextResponse.redirect(googleAuthUrl(config, state, nonce));
  // Lax, so the cookie comes back on Google's top-level redirect.
  res.cookies.set(OAUTH_COOKIE, `${state}.${nonce}`, { ...sessionCookieOptions(), maxAge: 600 });
  return res;
}
