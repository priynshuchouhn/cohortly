import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { issueAttendanceToken } from "@/lib/services";
import { attendanceTokenRequestSchema } from "@/lib/validation";

export const POST = route(async req => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  const { sessionId } = attendanceTokenRequestSchema.parse(await req.json());
  return NextResponse.json(await issueAttendanceToken(user, sessionId));
});
