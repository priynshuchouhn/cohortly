import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { createPresetSheet, createSheet, listSheets, presetSchema, sheetSchema } from "@/lib/sheets";

export const GET = route(async req => NextResponse.json(await listSheets(await requireUser(req))));

export const POST = route(async req => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  const body = await req.json();
  // { preset } adds a ready-made sheet; anything else is a sheet the instructor wrote.
  const made = body && typeof body === "object" && "preset" in body ? await createPresetSheet(user, presetSchema.parse(body).preset) : await createSheet(user, sheetSchema.parse(body));
  return NextResponse.json(made, { status: 201 });
});
