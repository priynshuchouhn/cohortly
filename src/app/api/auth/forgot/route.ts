import { NextResponse } from "next/server";
import { connectDb } from "@/lib/db";
import { User } from "@/lib/models";
import { route } from "@/lib/http";
import { sendPasswordReset } from "@/lib/mail";
import { createLimiter } from "@/lib/rate-limit";
import { forgotPasswordSchema } from "@/lib/validation";

// Five requests per address in fifteen minutes, so this cannot be used to flood someone's inbox.
const limiter = createLimiter(5, 15 * 60_000);

/** Emails a reset link. The answer is the same whether or not the account exists. */
export const POST = route(async req => {
  const { email } = forgotPasswordSchema.parse(await req.json());
  const address = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  limiter.check(address);
  limiter.fail(address);
  await connectDb();
  const user = await User.findOne({ email: email.toLowerCase(), status: "ACTIVE" }).select("name email");
  if (user) await sendPasswordReset(user);
  return NextResponse.json({ ok: true });
});
