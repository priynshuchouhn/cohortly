import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { IdContext, route, routeId } from "@/lib/http";
import { removePractice } from "@/lib/fun";

export const DELETE = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  await removePractice(user, await routeId(ctx));
  return NextResponse.json({ ok: true });
});
