import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { IdContext, route, routeId } from "@/lib/http";
import { hintsSchema, revealHint, setHints } from "@/lib/learn";
import { objectId } from "@/lib/validation";

/** A student reveals the next hint for a problem. */
export const POST = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["STUDENT"]);
  const { problemId } = (await req.json()) as { problemId?: string };
  return NextResponse.json(await revealHint(user, await routeId(ctx), objectId.parse(problemId)));
});

/** Staff write a problem's hints and pattern tags. */
export const PUT = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(await setHints(user, await routeId(ctx), hintsSchema.parse(await req.json())));
});
