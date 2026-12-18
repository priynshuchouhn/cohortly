import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { manualAttendance } from "@/lib/manage";
import { manualAttendanceSchema } from "@/lib/validation";

export const POST = route(async req => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(await manualAttendance(user, manualAttendanceSchema.parse(await req.json())));
});
