import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { IdContext, route, routeId } from "@/lib/http";
import { addMaterial, removeMaterial } from "@/lib/manage";
import { materialSchema, materialType, objectId } from "@/lib/validation";

const lists = (m: { notes: unknown; videos: unknown; practice: unknown }) => ({ notes: m.notes, videos: m.videos, practice: m.practice });

/** Adds a note, a YouTube video or a practice question to a module. */
export const POST = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(lists(await addMaterial(user, await routeId(ctx), materialSchema.parse(await req.json()))), { status: 201 });
});

export const DELETE = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  const type = materialType.parse(req.nextUrl.searchParams.get("type"));
  const item = objectId.parse(req.nextUrl.searchParams.get("item"));
  return NextResponse.json(lists(await removeMaterial(user, await routeId(ctx), type, item)));
});
