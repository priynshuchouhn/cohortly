import { NextResponse } from "next/server";
import { setSessionCookie } from "@/lib/auth";
import { HttpError, route } from "@/lib/http";
import { userForPasswordToken } from "@/lib/mail";
import { createLimiter } from "@/lib/rate-limit";
import { hashPassword } from "@/lib/services";
import { resetPasswordSchema } from "@/lib/validation";

const limiter = createLimiter(10, 15 * 60_000);

/** Sets a new password from an emailed link, signs the person in, and ends every older session. */
export const POST = route(async req => {
  const input = resetPasswordSchema.parse(await req.json());
  const address = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  limiter.check(address);
  const user = await userForPasswordToken(input.token);
  if (!user) {
    limiter.fail(address);
    throw new HttpError(400, "This link has expired or was already used. Ask for a new one.");
  }
  user.passwordHash = await hashPassword(input.password);
  user.mustChangePassword = false;
  user.passwordChangedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
  user.resetTokenHash = undefined;
  user.resetTokenExpires = undefined;
  await user.save();
  const res = NextResponse.json({ ok: true });
  await setSessionCookie(res, String(user._id));
  return res;
});
