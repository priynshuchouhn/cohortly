import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { IdContext, route, routeId } from "@/lib/http";
import { updateSession } from "@/lib/manage";
import { sessionPatchSchema } from "@/lib/validation";

export const PATCH = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(await updateSession(user, await routeId(ctx), sessionPatchSchema.parse(await req.json())));
});
