import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { IdContext, route, routeId } from "@/lib/http";
import { decideAbsence } from "@/lib/engage";
import { absenceDecisionSchema } from "@/lib/validation";

export const PATCH = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(await decideAbsence(user, await routeId(ctx), absenceDecisionSchema.parse(await req.json()).status));
});
