import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { IdContext, route, routeId } from "@/lib/http";
import { giveFeedback, mockFeedbackSchema } from "@/lib/mock";

export const POST = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["STUDENT"]);
  return NextResponse.json(await giveFeedback(user, await routeId(ctx), mockFeedbackSchema.parse(await req.json())));
});
