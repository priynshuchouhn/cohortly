import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Session } from "@/lib/models";
import { sessionSchema } from "@/lib/validation";
import { route } from "@/lib/http";
import { createSessions } from "@/lib/manage";
import { sessionScope } from "@/lib/services";

export const GET = route(async req => {
  const user = await requireUser(req);
  await connectDb();
  const sessions = await Session.find(sessionScope(user))
    .populate("cohortId", "name code").populate("instructorId", "name").populate("moduleId", "name").sort({ startsAt: 1 }).lean();
  return NextResponse.json(sessions);
});

export const POST = route(async req => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  const sessions = await createSessions(user, sessionSchema.parse(await req.json()));
  // A single session keeps the original response shape; a series returns the list.
  return NextResponse.json(sessions.length === 1 ? sessions[0] : { created: sessions.length, sessions }, { status: 201 });
});
