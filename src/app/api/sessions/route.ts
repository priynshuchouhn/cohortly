import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Module, Session, User } from "@/lib/models";
import { sessionSchema } from "@/lib/validation";
import { HttpError, forbidden, route } from "@/lib/http";
import { notifyCohortStudents } from "@/lib/notify";
import { requireCohort, sessionScope, staffCohortIds } from "@/lib/services";

export const GET = route(async req => {
  const user = await requireUser(req);
  await connectDb();
  const sessions = await Session.find(sessionScope(user))
    .populate("cohortId", "name code").populate("instructorId", "name").populate("moduleId", "name").sort({ startsAt: 1 }).lean();
  return NextResponse.json(sessions);
});

export const POST = route(async req => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  const input = sessionSchema.parse(await req.json());
  const institutionId = user.institutionId;

  // Every referenced record must belong to the caller's institution.
  await requireCohort(institutionId, input.cohortId);
  if (user.role === "INSTRUCTOR") {
    if (input.instructorId !== user.id) throw forbidden();
    if (!(await staffCohortIds(user))?.includes(input.cohortId)) throw forbidden();
  }
  await connectDb();
  if (!(await User.exists({ _id: input.instructorId, institutionId, role: "INSTRUCTOR", status: "ACTIVE" }))) {
    throw new HttpError(400, "That instructor does not exist in your institution");
  }
  if (input.moduleId && !(await Module.exists({ _id: input.moduleId, institutionId }))) {
    throw new HttpError(400, "That module does not exist in your institution");
  }
  const session = await Session.create({ ...input, institutionId });
  await notifyCohortStudents(institutionId, input.cohortId, { type: "SESSION", title: `New session: ${input.title}`, message: `Starts ${input.startsAt.toUTCString()}.`, link: `/sessions/${session._id}` });
  return NextResponse.json(session, { status: 201 });
});
