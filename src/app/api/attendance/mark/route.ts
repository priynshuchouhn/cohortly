import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { markAttendance } from "@/lib/services";
import { attendanceMarkSchema } from "@/lib/validation";

export const POST = route(async req => {
  const user = await requireUser(req, ["STUDENT"]);
  const { token } = attendanceMarkSchema.parse(await req.json());
  return NextResponse.json(await markAttendance(token, user));
});
