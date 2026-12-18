import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { IdContext, route, routeId } from "@/lib/http";
import { updateCohort } from "@/lib/manage";
import { deleteCohort } from "@/lib/remove";
import { cohortPatchSchema } from "@/lib/validation";

export const PATCH = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(await updateCohort(user, await routeId(ctx), cohortPatchSchema.parse(await req.json())));
});

/** Permanently deletes a cohort and its work. Admins only; the people in it keep their accounts. */
export const DELETE = route<IdContext>(async (req, ctx) => NextResponse.json(await deleteCohort(await requireUser(req, ["ADMIN"]), await routeId(ctx))));
