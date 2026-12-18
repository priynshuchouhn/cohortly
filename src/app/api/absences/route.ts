import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { requestAbsence } from "@/lib/engage";
import { absenceSchema } from "@/lib/validation";

export const POST = route(async req => {
  const user = await requireUser(req, ["STUDENT"]);
  return NextResponse.json(await requestAbsence(user, absenceSchema.parse(await req.json())), { status: 201 });
});
