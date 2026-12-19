import { z } from "zod";

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid identifier");

export const loginSchema = z.object({ email: z.string().email(), password: z.string().min(8) });

export const passwordChangeSchema = z
  .object({ currentPassword: z.string().min(1), newPassword: z.string().min(10, "Use at least 10 characters").max(128) })
  .refine(x => x.newPassword !== x.currentPassword, { message: "Choose a password you have not used here before", path: ["newPassword"] });

export const forgotPasswordSchema = z.object({ email: z.string().trim().email() });
export const resetPasswordSchema = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/, "This link is not valid"), password: z.string().min(10, "Use at least 10 characters").max(128) });

export const personSchema = z.object({
  name: z.string().trim().min(2),
  email: z.string().email(),
  role: z.enum(["INSTRUCTOR", "STUDENT"]),
  cohortId: objectId.optional(),
  leetcodeUsername: z.string().trim().optional(),
});

/** "Correctness: 50" style lines from the course form. */
const rubricLine = z.string().trim().regex(/^[^:]{2,40}:\s*\d{1,3}$/, "Write each criterion as Name: marks, for example Correctness: 50")
  .transform(line => { const [label, max] = line.split(":"); return { label: label.trim(), max: Number(max) }; })
  .refine(c => c.max >= 1 && c.max <= 100, "Marks must be between 1 and 100");
export const courseSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).optional(),
  rubric: z.array(rubricLine).max(8).optional(),
  levelNames: z.array(z.string().trim().min(2).max(30)).max(10).optional(),
});

export const cohortSchema = z
  .object({ courseId: objectId.optional(), name: z.string().trim().min(2), code: z.string().trim().min(2).max(12).transform(v => v.toUpperCase()).optional(), startDate: z.coerce.date(), endDate: z.coerce.date(), instructorIds: z.array(objectId).max(20).optional() })
  .refine(x => x.endDate > x.startDate, { message: "End date must follow start date", path: ["endDate"] });

export const sessionSchema = z
  .object({
    // Optional weekly repetition. Weekdays are 0 (Sunday) to 6 in the scheduler's own timezone.
    repeat: z.object({ weeks: z.number().int().min(1).max(26), weekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(), tzOffset: z.number().int().min(-840).max(840).optional() }).optional(),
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

const httpUrl = z.string().url().refine(u => /^https?:\/\//i.test(u), "Use an http or https link");

export const submissionSchema = z.object({
  assignmentId: objectId,
  problemId: objectId,
  // Which of these is required depends on what the problem asks for; createSubmission checks that.
  language: z.enum(["JAVA", "CPP", "PYTHON", "JAVASCRIPT"]).optional(),
  code: z.string().max(100_000).optional(),
  link: httpUrl.optional().or(z.literal("")),
  confidence: z.enum(["GUESSED", "UNSURE", "SURE"]).optional(),
  explanation: z.string().max(10_000).optional(),
  leetcodeUrl: z.string().url().optional().or(z.literal("")),
  audioUploadId: objectId.optional(),
});

export const evaluationSchema = z
  .object({
    status: z.enum(["APPROVED", "CHANGES_REQUESTED", "REJECTED"]),
    marks: z.number().min(0).max(100).optional(),
    // Scores keyed by rubric criterion. When present, the mark is derived from them.
    rubric: z.record(z.string(), z.number().min(0)).optional(),
    comments: z.string().trim().min(2).max(10_000),
  })
  .refine(x => x.marks !== undefined || (x.rubric && Object.keys(x.rubric).length > 0), { message: "Give marks or rubric scores", path: ["marks"] });

export const attendanceTokenRequestSchema = z.object({ sessionId: objectId });
export const attendanceMarkSchema = z.object({ token: z.string().min(1).max(1024) });

/* Management */


export const moduleSchema = z.object({
  courseId: objectId.optional(),
  name: z.string().trim().min(2),
  description: z.string().trim().max(2000).optional(),
  objectives: z.array(z.string().trim().min(1)).max(20).optional(),
  order: z.number().int().min(1).max(999),
  minimumVerified: z.number().int().min(1).max(100),
  status: z.enum(["DRAFT", "PUBLISHED"]).optional(),
});
export const modulePatchSchema = moduleSchema.partial();
/** Every module of one course, in the order they should now run. */
/** Several modules to publish, move to draft, delete, or empty of their notes, videos and practice questions. */
export const moduleBulkSchema = z.object({ ids: z.array(objectId).min(1).max(999), what: z.enum(["publish", "draft", "modules", "contents"]) });
export const moduleOrderSchema = z.object({ courseId: objectId.optional(), ids: z.array(objectId).min(1).max(999) });

export const problemSchema = z.object({
  title: z.string().trim().min(2),
  url: httpUrl.optional().or(z.literal("")),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD"]),
  points: z.number().int().min(0).max(1000).optional(),
  kind: z.enum(["CODE", "LINK", "TEXT"]).default("CODE"),
  hints: z.array(z.string().trim().min(1).max(600)).max(3).optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(5).optional(),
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

const quizQuestion = z.object({
  text: z.string().trim().min(3).max(1000),
  options: z.array(z.string().trim().min(1).max(300)).min(2, "Give at least two options").max(6),
  answer: z.number().int().min(0).max(5),
  points: z.number().int().min(1).max(100).default(1),
});
export const quizSchema = z.object({
  cohortId: objectId,
  moduleId: objectId.optional().or(z.literal("")),
  title: z.string().trim().min(3).max(120),
  instructions: z.string().trim().max(2000).optional(),
  timeLimitMinutes: z.coerce.number().int().min(1).max(300).optional(),
  closesAt: z.coerce.date().optional(),
  questions: z.array(quizQuestion).min(1, "Add at least one question").max(60),
});
export const quizPatchSchema = z.object({
  title: z.string().trim().min(3).max(120).optional(),
  instructions: z.string().trim().max(2000).optional(),
  timeLimitMinutes: z.coerce.number().int().min(1).max(300).nullable().optional(),
  closesAt: z.coerce.date().nullable().optional(),
  status: z.enum(["DRAFT", "PUBLISHED"]).optional(),
});
// confidence per question: 0 guessed, 1 unsure, 2 sure, -1 not said.
export const quizAnswersSchema = z.object({ answers: z.array(z.number().int().min(-1).max(5)).max(60), confidence: z.array(z.number().int().min(-1).max(2)).max(60).optional() });

export const announcementSchema = z.object({ cohortId: objectId.optional().or(z.literal("")), title: z.string().trim().min(3).max(120), body: z.string().trim().min(3).max(4000), pinned: z.boolean().optional() });

export const personPatchSchema = z.object({
  enrollmentDate: z.coerce.date().max(new Date(Date.now() + 366 * 86_400_000)).optional(),
  name: z.string().trim().min(2).optional(),
  cohortId: objectId.nullable().optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  leetcodeUsername: z.string().trim().max(40).nullable().optional(),
  resetPassword: z.boolean().optional(),
});

export const cohortPatchSchema = z.object({
  courseId: objectId.optional(),
  name: z.string().trim().min(2).optional(),
  code: z.string().trim().min(2).max(12).transform(v => v.toUpperCase()).optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  status: z.enum(["ACTIVE", "UPCOMING", "COMPLETED"]).optional(),
  instructorIds: z.array(objectId).max(20).optional(),
  // Staff can switch private messages and office hours off for one cohort.
  messagesOff: z.boolean().optional(),
  officeHoursOff: z.boolean().optional(),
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

/** The 11-character id from any of the usual YouTube link shapes, or null. */
export function youtubeId(link: string) {
  try {
    const url = new URL(link.trim());
    const host = url.hostname.replace(/^(www\.|m\.|music\.)/, "");
    let id: string | null = null;
    if (host === "youtu.be") id = url.pathname.slice(1).split("/")[0];
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      const [, first, second] = url.pathname.split("/");
      id = first === "watch" ? url.searchParams.get("v") : ["embed", "shorts", "live", "v"].includes(first) ? second : null;
    }
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

export const materialSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("NOTE"), title: z.string().trim().min(2).max(120), url: httpUrl.optional(), uploadId: objectId.optional() })
    .refine(x => Boolean(x.url) !== Boolean(x.uploadId), { message: "Provide either a link or a file", path: ["url"] }),
  z.object({ type: z.literal("VIDEO"), title: z.string().trim().min(2).max(120), url: z.string().trim().refine(u => youtubeId(u) !== null, "Paste a YouTube link, for example https://www.youtube.com/watch?v=…") }),
  z.object({ type: z.literal("PRACTICE"), title: z.string().trim().min(2).max(120), url: httpUrl.optional(), difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).default("EASY") }),
]);
export const materialType = z.enum(["NOTE", "VIDEO", "PRACTICE"]);

export const manualAttendanceSchema = z.object({
  sessionId: objectId,
  studentId: objectId,
  status: z.enum(["PRESENT", "LATE", "ABSENT"]),
  reason: z.string().trim().max(500).optional(),
});

export const peerReviewSchema = z.object({ rating: z.number().int().min(1).max(5), comments: z.string().trim().min(10, "Write at least a sentence of feedback").max(5000) });
export const notificationReadSchema = z.object({ id: objectId.optional() });

/* Second wave */

export const settingsSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  attendanceTokenSeconds: z.number().int().min(5).max(120).optional(),
  attendanceOpensBeforeMinutes: z.number().int().min(0).max(120).optional(),
  lateAfterMinutes: z.number().int().min(0).max(120).optional(),
  lateSubmissionDays: z.number().int().min(0).max(60).optional(),
  latePenaltyPercent: z.number().int().min(0).max(100).optional(),
  reminderHours: z.number().int().min(1).max(168).optional(),
  staleReviewDays: z.number().int().min(1).max(30).optional(),
  points: z.object({ easy: z.number().int().min(0).max(1000), medium: z.number().int().min(0).max(1000), hard: z.number().int().min(0).max(1000) }).partial().optional(),
  // One criterion per line, written "Label: maximum".
  rubric: z.array(z.string().trim().regex(/^[^:]{2,40}:\s*\d{1,3}$/, 'Write each criterion as "Label: maximum"')).max(8).optional(),
});

const importRow = z.object({
  name: z.string().trim().min(2, "Name is too short"),
  email: z.string().trim().toLowerCase().email("Not a valid email"),
  role: z.enum(["STUDENT", "INSTRUCTOR"], "Role must be student or instructor"),
  cohortCode: z.string().trim().optional(),
  leetcodeUsername: z.string().trim().max(40).optional(),
});
export const importRowSchema = importRow;
export const bulkSchema = z.object({ kind: z.enum(["daily", "modules", "curriculum", "assignments"]), courseId: objectId.optional(), cohortId: objectId.optional(), rows: z.array(z.record(z.string(), z.string())).min(1, "The file has no rows").max(500, "Upload at most 500 rows at a time"), commit: z.boolean().optional() });
export const importSchema = z.object({ rows: z.array(z.record(z.string(), z.string())).min(1, "The file has no rows").max(300, "Import at most 300 people at a time"), commit: z.boolean().optional() });

export const inlineCommentSchema = z.object({ versionId: objectId, line: z.number().int().min(1).max(100_000), text: z.string().trim().min(1).max(2000) });
export const extensionSchema = z.object({ studentId: objectId, deadline: z.coerce.date().nullable(), reason: z.string().trim().max(300).optional() });
export const postSchema = z.object({ targetType: z.enum(["ASSIGNMENT", "SESSION"]), targetId: objectId, parentId: objectId.optional(), body: z.string().trim().min(2).max(4000) });
export const absenceSchema = z.object({ sessionId: objectId, reason: z.string().trim().min(5, "Give a short reason").max(500) });
export const practiceSchema = z.object({ courseId: objectId.optional(), title: z.string().trim().min(2).max(120), url: z.string().trim().url().refine(u => /^https?:\/\//i.test(u), "Use an http or https link").optional().or(z.literal("")), difficulty: z.enum(["EASY", "MEDIUM", "HARD"]) });
export const absenceDecisionSchema = z.object({ status: z.enum(["APPROVED", "DECLINED"]) });
export const pushSubscriptionSchema = z.object({ endpoint: z.string().url().max(1000), keys: z.object({ p256dh: z.string().min(10).max(300), auth: z.string().min(10).max(300) }) });

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(200),
  password: z.string().min(10, "Use at least 10 characters").max(128),
});
export const joinSchema = z.object({ code: z.string().trim().min(4, "Enter the join code from your instructor").max(20) });
export const joinDecisionSchema = z.object({ ids: z.array(objectId).min(1, "Pick at least one request").max(300), action: z.enum(["APPROVE", "DECLINE"]) });
export const joinCodeSchema = z.object({ action: z.enum(["ROTATE", "OPEN", "CLOSE"]) });

export const messageSchema = z.object({ to: objectId, body: z.string().trim().min(1, "Write a message").max(4000) });
export const officeSlotsSchema = z.object({
  startsAt: z.coerce.date(),
  minutes: z.coerce.number().int().min(10).max(120),
  count: z.coerce.number().int().min(1).max(12).default(1),
  location: z.string().trim().max(300).optional(),
});
export const officeBookSchema = z.object({ topic: z.string().trim().max(300).optional() });
