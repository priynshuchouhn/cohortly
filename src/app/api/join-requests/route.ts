import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { decideJoinRequests, listJoinRequests } from "@/lib/join";
import { joinDecisionSchema } from "@/lib/validation";

export const GET = route(async req => NextResponse.json(await listJoinRequests(await requireUser(req, ["ADMIN", "INSTRUCTOR"]))));

/** Approves or declines one or many requests in a single call. */
export const POST = route(async req => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  const { ids, action } = joinDecisionSchema.parse(await req.json());
  return NextResponse.json(await decideJoinRequests(user, ids, action));
});
