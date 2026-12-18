import { z } from "zod";

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid identifier");

export const loginSchema = z.object({ email: z.string().email(), password: z.string().min(8) });

export const passwordChangeSchema = z
  .object({ currentPassword: z.string().min(1), newPassword: z.string().min(10, "Use at least 10 characters").max(128) })
  .refine(x => x.newPassword !== x.currentPassword, { message: "Choose a password you have not used here before", path: ["newPassword"] });

export const personSchema = z.object({
  name: z.string().trim().min(2),
  email: z.string().email(),
  role: z.enum(["INSTRUCTOR", "STUDENT"]),
  cohortId: objectId.optional(),
  leetcodeUsername: z.string().trim().optional(),
});

export const cohortSchema = z
  .object({ name: z.string().trim().min(2), code: z.string().trim().min(2).max(12), startDate: z.coerce.date(), endDate: z.coerce.date() })
  .refine(x => x.endDate > x.startDate, { message: "End date must follow start date", path: ["endDate"] });

export const sessionSchema = z
  .object({
    cohortId: objectId,
    moduleId: objectId.optional(),
    instructorId: objectId,
    title: z.string().trim().min(3),
    description: z.string().optional(),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
    location: z.string().optional(),
    preparation: z.string().optional(),
  })
  .refine(x => x.endsAt > x.startsAt, { message: "End time must follow start time", path: ["endsAt"] });

export const submissionSchema = z.object({
  assignmentId: objectId,
  problemId: objectId,
  language: z.enum(["JAVA", "CPP", "PYTHON", "JAVASCRIPT"]),
  code: z.string().min(10).max(100_000),
  explanation: z.string().max(10_000).optional(),
  leetcodeUrl: z.string().url().optional().or(z.literal("")),
  audioUploadId: objectId.optional(),
});

export const evaluationSchema = z.object({
  status: z.enum(["APPROVED", "CHANGES_REQUESTED", "REJECTED"]),
  marks: z.number().min(0).max(100),
  comments: z.string().trim().min(2).max(10_000),
});

export const attendanceTokenRequestSchema = z.object({ sessionId: objectId });
export const attendanceMarkSchema = z.object({ token: z.string().min(1).max(1024) });

/* Management */

const httpUrl = z.string().url().refine(u => /^https?:\/\//i.test(u), "Use an http or https link");

export const moduleSchema = z.object({
  name: z.string().trim().min(2),
  description: z.string().trim().max(2000).optional(),
  objectives: z.array(z.string().trim().min(1)).max(20).optional(),
  order: z.number().int().min(1).max(999),
  minimumVerified: z.number().int().min(1).max(100),
  status: z.enum(["DRAFT", "PUBLISHED"]).optional(),
});
export const modulePatchSchema = moduleSchema.partial();

const problemSchema = z.object({
  title: z.string().trim().min(2),
  url: httpUrl.optional().or(z.literal("")),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD"]),
  points: z.number().int().min(0).max(1000).optional(),
});
export const assignmentSchema = z.object({
  cohortId: objectId,
  moduleId: objectId,
  title: z.string().trim().min(3),
  deadline: z.coerce.date().optional(),
  instructions: z.string().trim().max(5000).optional(),
  audioRequired: z.boolean().optional(),
  peerReview: z.boolean().optional(),
  problems: z.array(problemSchema).min(1, "Add at least one problem").max(30),
});
export const assignmentPatchSchema = z.object({
  title: z.string().trim().min(3).optional(),
  deadline: z.coerce.date().nullable().optional(),
  instructions: z.string().trim().max(5000).optional(),
  audioRequired: z.boolean().optional(),
  peerReview: z.boolean().optional(),
  addProblems: z.array(problemSchema).max(30).optional(),
});

export const personPatchSchema = z.object({
  name: z.string().trim().min(2).optional(),
  cohortId: objectId.nullable().optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  leetcodeUsername: z.string().trim().max(40).nullable().optional(),
  resetPassword: z.boolean().optional(),
});

export const cohortPatchSchema = z.object({
  name: z.string().trim().min(2).optional(),
  code: z.string().trim().min(2).max(12).optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  status: z.enum(["ACTIVE", "UPCOMING", "COMPLETED"]).optional(),
  instructorIds: z.array(objectId).max(20).optional(),
});

export const sessionPatchSchema = z.object({
  title: z.string().trim().min(3).optional(),
  description: z.string().nullable().optional(),
  startsAt: z.coerce.date().optional(),
  endsAt: z.coerce.date().optional(),
  location: z.string().nullable().optional(),
  preparation: z.string().nullable().optional(),
  moduleId: objectId.nullable().optional(),
  status: z.enum(["SCHEDULED", "COMPLETED", "CANCELLED"]).optional(),
});

export const resourceSchema = z
  .object({ title: z.string().trim().min(2), url: httpUrl.optional(), uploadId: objectId.optional(), published: z.boolean().optional() })
  .refine(x => Boolean(x.url) !== Boolean(x.uploadId), { message: "Provide either a link or a file", path: ["url"] });

export const manualAttendanceSchema = z.object({
  sessionId: objectId,
  studentId: objectId,
  status: z.enum(["PRESENT", "LATE", "ABSENT"]),
  reason: z.string().trim().max(500).optional(),
});

export const peerReviewSchema = z.object({ rating: z.number().int().min(1).max(5), comments: z.string().trim().min(10, "Write at least a sentence of feedback").max(5000) });
export const notificationReadSchema = z.object({ id: objectId.optional() });
