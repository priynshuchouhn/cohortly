import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route, routeId, type IdContext } from "@/lib/http";
import { deleteSheet, getSheet, sheetPatchSchema, updateSheet } from "@/lib/sheets";

export const GET = route<IdContext>(async (req, ctx) => NextResponse.json(await getSheet(await requireUser(req), await routeId(ctx))));

/** Rename, publish, add pasted problems or remove one. */
export const PATCH = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(await updateSheet(user, await routeId(ctx), sheetPatchSchema.parse(await req.json())));
});

export const DELETE = route<IdContext>(async (req, ctx) => NextResponse.json(await deleteSheet(await requireUser(req, ["ADMIN", "INSTRUCTOR"]), await routeId(ctx))));
