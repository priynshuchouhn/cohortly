import { NextResponse } from "next/server";
import { setSessionCookie } from "@/lib/auth";
import { route } from "@/lib/http";
import { register } from "@/lib/join";
import { createLimiter } from "@/lib/rate-limit";
import { registerSchema } from "@/lib/validation";

// Generous, because a whole class may register from one campus network address, but still a ceiling on scripted sign-ups.
const limiter = createLimiter(60, 15 * 60_000);

/** Creates a student account and signs it in. The account can only ask to join a cohort until staff approve. */
export const POST = route(async req => {
  const address = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  limiter.check(address);
  limiter.fail(address);
  const user = await register(registerSchema.parse(await req.json()));
  const res = NextResponse.json({ user: { id: String(user._id), name: user.name, email: user.email, role: user.role } }, { status: 201 });
  await setSessionCookie(res, String(user._id));
  return res;
});
