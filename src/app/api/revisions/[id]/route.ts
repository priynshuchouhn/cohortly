import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { IdContext, route, routeId } from "@/lib/http";
import { markRevision } from "@/lib/learn";

export const POST = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["STUDENT"]);
  const { remembered } = z.object({ remembered: z.boolean() }).parse(await req.json());
  return NextResponse.json(await markRevision(user, await routeId(ctx), remembered));
});
