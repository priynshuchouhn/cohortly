import { cache } from "react";
import type { z } from "zod";
import { connectDb } from "./db";
import { Cohort, Course, Module, Practice } from "./models";
import type { SessionUser } from "./auth";
import { HttpError, notFound } from "./http";
import { audit } from "./audit";
import { criterionKey, getSettings } from "./settings";
import type { courseSchema } from "./validation";

let migrated = false;

export type CourseRow = { _id: unknown; name: string; description?: string; rubric?: { key: string; label: string; max: number }[]; levelNames?: string[]; status?: string };

/**
 * The courses an institution teaches. A course owns its curriculum, daily practice pool,
 * rubric and level names; each cohort runs one course. Workspaces created before courses
 * existed get a first course holding everything they already had.
 */
export const listCourses = cache(async (institutionId: string): Promise<CourseRow[]> => {
  await connectDb();
  let courses: CourseRow[] = await Course.find({ institutionId }).sort({ createdAt: 1, _id: 1 }).lean();
  if (!courses.length) {
    try { await Course.create({ institutionId, name: "Data Structures and Algorithms" }); } catch (error) { if ((error as { code?: number }).code !== 11000) throw error; }
    courses = await Course.find({ institutionId }).sort({ createdAt: 1, _id: 1 }).lean();
  }
  // Module positions used to be unique across the whole institution; they are now unique per course.
  if (!migrated) {
    migrated = true;
    await Module.collection.dropIndex("institutionId_1_order_1").catch(() => undefined);
    await Module.syncIndexes().catch(() => undefined);
  }
  const orphan = { institutionId, courseId: { $exists: false } };
  const first = { courseId: courses[0]._id };
  await Promise.all([Module.updateMany(orphan, first), Cohort.updateMany(orphan, first), Practice.updateMany(orphan, first)]);
  return courses;
});

export async function courseFor(institutionId: string, cohortId?: unknown): Promise<CourseRow> {
  const courses = await listCourses(institutionId);
  if (!cohortId) return courses[0];
  const cohort = await Cohort.findOne({ _id: cohortId, institutionId }).select("courseId").lean();
  return courses.find(c => String(c._id) === String(cohort?.courseId)) ?? courses[0];
}

/** The rubric work in a cohort is marked against: the course's own, or the institution's. */
export async function rubricFor(institutionId: string, cohortId?: unknown) {
  const course = await courseFor(institutionId, cohortId);
  return course.rubric?.length ? course.rubric.map(c => ({ key: c.key, label: c.label, max: c.max })) : (await getSettings(institutionId)).rubric;
}

type Input = z.infer<typeof courseSchema>;
const fields = (input: Partial<Input>) => ({
  ...(input.name !== undefined ? { name: input.name } : {}),
  ...(input.description !== undefined ? { description: input.description } : {}),
  ...(input.rubric !== undefined ? { rubric: input.rubric.map(c => ({ key: criterionKey(c.label), label: c.label, max: c.max })) } : {}),
  ...(input.levelNames !== undefined ? { levelNames: input.levelNames } : {}),
});

export async function createCourse(admin: SessionUser, input: Input) {
  await listCourses(admin.institutionId);
  try {
    const course = await Course.create({ institutionId: admin.institutionId, ...fields(input) });
    await audit(admin, { action: "course.create", targetType: "Course", targetId: course._id, summary: `Created course "${input.name}"` });
    return course;
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw new HttpError(409, "A course with that name already exists");
    throw error;
  }
}

export async function updateCourse(admin: SessionUser, id: string, input: Partial<Input>) {
  await connectDb();
  const course = await Course.findOneAndUpdate({ _id: id, institutionId: admin.institutionId }, fields(input), { returnDocument: "after" });
  if (!course) throw notFound("Course");
  await audit(admin, { action: "course.update", targetType: "Course", targetId: course._id, summary: `Edited course "${course.name}" (${Object.keys(input).join(", ")})` });
  return course;
}

/** Throws unless the course belongs to the institution; returns the first course when none is named. */
export async function requireCourse(institutionId: string, courseId?: string | null) {
  const courses = await listCourses(institutionId);
  if (!courseId) return courses[0];
  const course = courses.find(c => String(c._id) === courseId);
  if (!course) throw new HttpError(400, "That course does not exist in your institution");
  return course;
}
