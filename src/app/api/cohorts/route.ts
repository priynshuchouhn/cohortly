import { NextResponse } from "next/server";
import { requireCourse } from "@/lib/courses";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Cohort } from "@/lib/models";
import { cohortSchema } from "@/lib/validation";
import { route } from "@/lib/http";
import { audit } from "@/lib/audit";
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

export const POST = route(async req => {
  const user = await requireUser(req, ["ADMIN"]);
  const input = cohortSchema.parse(await req.json());
  await connectDb();
  const course = await requireCourse(user.institutionId, input.courseId);
  const cohort = await Cohort.create({ ...input, courseId: course._id, institutionId: user.institutionId });
  await audit(user, { action: "cohort.create", targetType: "Cohort", targetId: cohort._id, summary: `Created cohort "${input.name}"` });
  return NextResponse.json(cohort, { status: 201 });
});
