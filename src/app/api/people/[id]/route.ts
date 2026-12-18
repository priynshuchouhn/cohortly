import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { IdContext, route, routeId } from "@/lib/http";
import { updatePerson } from "@/lib/manage";
import { deletePerson } from "@/lib/remove";
import { personPatchSchema } from "@/lib/validation";

export const PATCH = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["ADMIN"]);
  return NextResponse.json(await updatePerson(user, await routeId(ctx), personPatchSchema.parse(await req.json())));
});

/** Permanently deletes a student or instructor. Admins only. */
export const DELETE = route<IdContext>(async (req, ctx) => NextResponse.json(await deletePerson(await requireUser(req, ["ADMIN"]), await routeId(ctx))));
