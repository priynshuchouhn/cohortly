import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { IdContext, route, routeId } from "@/lib/http";
import { updateCourse } from "@/lib/courses";
import { deleteCourse } from "@/lib/remove";
import { courseSchema } from "@/lib/validation";

export const PATCH = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["ADMIN"]);
  return NextResponse.json(await updateCourse(user, await routeId(ctx), courseSchema.partial().parse(await req.json())));
});

/** Deletes a course no cohort studies, with its modules and daily problems. */
export const DELETE = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["ADMIN"]);
  return NextResponse.json(await deleteCourse(user, await routeId(ctx)));
});
