import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { IdContext, route, routeId } from "@/lib/http";
import { completePeerReview, reassignPeerReview } from "@/lib/peer";
import { peerReviewSchema } from "@/lib/validation";

/** A student submits the review assigned to them. */
export const POST = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["STUDENT"]);
  return NextResponse.json(await completePeerReview(user, await routeId(ctx), peerReviewSchema.parse(await req.json())));
});

/** Staff hand a pending review to a different classmate. */
export const PATCH = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(await reassignPeerReview(user, await routeId(ctx)));
});
