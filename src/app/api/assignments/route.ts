import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Assignment } from "@/lib/models";
import { route } from "@/lib/http";
import { createAssignment } from "@/lib/manage";
import { staffCohortIds } from "@/lib/services";
import { assignmentSchema } from "@/lib/validation";

export const GET = route(async req => {
  const user = await requireUser(req);
  await connectDb();
  const query: Record<string, unknown> = { institutionId: user.institutionId };
  const cohortIds = await staffCohortIds(user);
  if (cohortIds) query.cohortId = { $in: cohortIds };
  return NextResponse.json(await Assignment.find(query).populate("moduleId", "name").populate("cohortId", "name").sort({ deadline: 1 }).lean());
});

export const POST = route(async req => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(await createAssignment(user, assignmentSchema.parse(await req.json())), { status: 201 });
});
