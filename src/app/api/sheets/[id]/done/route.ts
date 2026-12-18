import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { route, routeId, type IdContext } from "@/lib/http";
import { tickSheet } from "@/lib/sheets";
import { objectId } from "@/lib/validation";

const schema = z.object({ problemId: objectId, done: z.boolean() });

/** A student's own tick on one problem of a sheet. */
export const POST = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["STUDENT"]);
  const { problemId, done } = schema.parse(await req.json());
  return NextResponse.json(await tickSheet(user, await routeId(ctx), problemId, done));
});
