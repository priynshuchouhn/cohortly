import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { pulseSchema, submitPulse } from "@/lib/pulse";

export const POST = route(async req => {
  const user = await requireUser(req, ["STUDENT"]);
  return NextResponse.json(await submitPulse(user, pulseSchema.parse(await req.json())));
});
