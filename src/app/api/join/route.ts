import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { HttpError, route } from "@/lib/http";
import { askToJoin, cancelJoin } from "@/lib/join";
import { createLimiter } from "@/lib/rate-limit";
import { joinSchema } from "@/lib/validation";

// Ten wrong codes per account in fifteen minutes, so join codes cannot be guessed.
const limiter = createLimiter(10, 15 * 60_000);

/** A signed-in student without a cohort asks to join one with its code. */
export const POST = route(async req => {
  const user = await requireUser(req, ["STUDENT"], { allowNoCohort: true });
  limiter.check(user.id);
  const { code } = joinSchema.parse(await req.json());
  try {
    return NextResponse.json(await askToJoin(user, code), { status: 201 });
  } catch (error) {
    if (error instanceof HttpError && error.status === 400) limiter.fail(user.id);
    throw error;
  }
});

export const DELETE = route(async req => NextResponse.json(await cancelJoin(await requireUser(req, ["STUDENT"], { allowNoCohort: true }))));
