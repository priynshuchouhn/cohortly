import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { IdContext, route, routeId } from "@/lib/http";
import { deletePost } from "@/lib/engage";

/** Authors remove their own posts; staff can remove any post in their cohorts. */
export const DELETE = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req);
  await deletePost(user, await routeId(ctx));
  return NextResponse.json({ ok: true });
});
