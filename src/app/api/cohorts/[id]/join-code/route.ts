import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { IdContext, route, routeId } from "@/lib/http";
import { setJoinCode } from "@/lib/join";
import { joinCodeSchema } from "@/lib/validation";

export const POST = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(await setJoinCode(user, await routeId(ctx), joinCodeSchema.parse(await req.json()).action));
});
