import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { createCourse, listCourses } from "@/lib/courses";
import { courseSchema } from "@/lib/validation";

export const GET = route(async req => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(await listCourses(user.institutionId));
});

export const POST = route(async req => {
  const user = await requireUser(req, ["ADMIN"]);
  return NextResponse.json(await createCourse(user, courseSchema.parse(await req.json())), { status: 201 });
});
