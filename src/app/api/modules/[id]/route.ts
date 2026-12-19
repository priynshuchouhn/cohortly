import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { IdContext, route, routeId } from "@/lib/http";
import { updateModule } from "@/lib/manage";
import { deleteModule } from "@/lib/remove";
import { modulePatchSchema } from "@/lib/validation";

export const PATCH = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(await updateModule(user, await routeId(ctx), modulePatchSchema.parse(await req.json())));
});

/** Deletes a module nothing is built on. One with assignments or sessions is refused with a 409. */
export const DELETE = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(await deleteModule(user, await routeId(ctx)));
});
