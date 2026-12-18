import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { updateSettings } from "@/lib/manage";
import { getSettings } from "@/lib/settings";
import { settingsSchema } from "@/lib/validation";

export const GET = route(async req => {
  const user = await requireUser(req);
  return NextResponse.json(await getSettings(user.institutionId));
});

export const PATCH = route(async req => {
  const user = await requireUser(req, ["ADMIN"]);
  await updateSettings(user, settingsSchema.parse(await req.json()));
  return NextResponse.json({ ok: true });
});
