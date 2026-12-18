import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { IdContext, route, routeId } from "@/lib/http";
import { removeMistake } from "@/lib/learn";

export const DELETE = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["STUDENT"]);
  await removeMistake(user, await routeId(ctx));
  return NextResponse.json({ ok: true });
});
