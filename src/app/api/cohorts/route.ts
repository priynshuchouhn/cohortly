import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Cohort } from "@/lib/models";
import { cohortSchema } from "@/lib/validation";
import { route } from "@/lib/http";
import { createCohort } from "@/lib/join";
import { staffCohortIds } from "@/lib/services";

export const GET = route(async req => {
  const user = await requireUser(req);
  await connectDb();
  const query: Record<string, unknown> = { institutionId: user.institutionId };
  const cohortIds = await staffCohortIds(user);
  if (cohortIds) query._id = { $in: cohortIds };
  // Students see who teaches them, but not staff contact details.
  const instructorFields = user.role === "STUDENT" ? "name" : "name email";
  return NextResponse.json(await Cohort.find(query).populate("instructorIds", instructorFields).sort({ createdAt: -1 }).lean());
});

/** Admins create cohorts and choose who teaches them; an instructor who creates one teaches it. */
export const POST = route(async req => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(await createCohort(user, cohortSchema.parse(await req.json())), { status: 201 });
});
