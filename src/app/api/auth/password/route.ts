import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { requireUser, setSessionCookie } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { User } from "@/lib/models";
import { HttpError, route } from "@/lib/http";
import { createLimiter } from "@/lib/rate-limit";
import { hashPassword } from "@/lib/services";
import { passwordChangeSchema } from "@/lib/validation";

const limiter = createLimiter(5, 15 * 60_000);

export const POST = route(async req => {
  const actor = await requireUser(req, undefined, { allowPasswordChange: true, allowNoCohort: true });
  const input = passwordChangeSchema.parse(await req.json());
  limiter.check(actor.id);

  await connectDb();
  const user = await User.findById(actor.id).select("+passwordHash");
  if (!user || !(await bcrypt.compare(input.currentPassword, user.passwordHash))) {
    limiter.fail(actor.id);
    throw new HttpError(400, "Your current password is incorrect");
  }
  limiter.reset(actor.id);

  user.passwordHash = await hashPassword(input.newPassword);
  user.mustChangePassword = false;
  // Whole seconds, to line up with the JWT "iat" claim. Every older session stops working.
  user.passwordChangedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
  await user.save();

  const res = NextResponse.json({ ok: true });
  await setSessionCookie(res, actor.id);
  return res;
});
