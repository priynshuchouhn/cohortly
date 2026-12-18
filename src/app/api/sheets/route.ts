import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { createSheet, listSheets, sheetSchema } from "@/lib/sheets";

export const GET = route(async req => NextResponse.json(await listSheets(await requireUser(req))));

export const POST = route(async req => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(await createSheet(user, sheetSchema.parse(await req.json())), { status: 201 });
});
