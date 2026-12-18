import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { createLimiter } from "@/lib/rate-limit";
import { syncLeetcode } from "@/lib/leetcode";
import { peopleScope } from "@/lib/services";

// One manual sync a minute per person; the scheduled job covers the rest.
const limiter = createLimiter(1, 60_000);

/** Students refresh their own profile; staff refresh everyone they can see. */
export const POST = route(async req => {
  const user = await requireUser(req);
  limiter.check(user.id);
  limiter.fail(user.id);
  return NextResponse.json(await syncLeetcode(await peopleScope(user)));
});
