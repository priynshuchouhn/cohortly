import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { IdContext, route, routeId } from "@/lib/http";
import { updateSession } from "@/lib/manage";
import { deleteSession } from "@/lib/remove";
import { sessionPatchSchema } from "@/lib/validation";

export const PATCH = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(await updateSession(user, await routeId(ctx), sessionPatchSchema.parse(await req.json())));
});

/** Deletes a session with everything recorded against it. An instructor can delete only their own. */
export const DELETE = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(await deleteSession(user, await routeId(ctx)));
});
