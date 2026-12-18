import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { listSlots, openSlots } from "@/lib/office";
import { officeSlotsSchema } from "@/lib/validation";

export const GET = route(async req => NextResponse.json(await listSlots(await requireUser(req))));

export const POST = route(async req => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(await openSlots(user, officeSlotsSchema.parse(await req.json())), { status: 201 });
});
