import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { IdContext, route, routeId } from "@/lib/http";
import { z } from "zod";
import { deletePost } from "@/lib/engage";
import { resolveDoubt } from "@/lib/doubts";

/** Authors remove their own posts; staff can remove any post in their cohorts. */
export const DELETE = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req);
  await deletePost(user, await routeId(ctx));
  return NextResponse.json({ ok: true });
});

/** Marks a question resolved, or reopens it. */
export const PATCH = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req);
  const { resolved } = z.object({ resolved: z.boolean() }).parse(await req.json());
  return NextResponse.json(await resolveDoubt(user, await routeId(ctx), resolved));
});
