import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route, routeId, type IdContext } from "@/lib/http";
import { feedbackSchema, giveFeedback } from "@/lib/session-feedback";

/** A student's one-tap answer to "how was this class", with an optional comment. */
export const POST = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["STUDENT"]);
  return NextResponse.json(await giveFeedback(user, await routeId(ctx), feedbackSchema.parse(await req.json())));
});
