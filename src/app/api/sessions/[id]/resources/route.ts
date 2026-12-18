import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { IdContext, route, routeId } from "@/lib/http";
import { addResource, removeResource } from "@/lib/manage";
import { objectId, resourceSchema } from "@/lib/validation";

export const POST = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  const session = await addResource(user, await routeId(ctx), resourceSchema.parse(await req.json()));
  return NextResponse.json(session.resources, { status: 201 });
});

export const DELETE = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  const resourceId = objectId.parse(req.nextUrl.searchParams.get("resource"));
  const session = await removeResource(user, await routeId(ctx), resourceId);
  return NextResponse.json(session.resources);
});
