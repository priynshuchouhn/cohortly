import { Schema, model, models, Types } from "mongoose";

const opts = { timestamps: true };
const oid = (ref: string) => ({ type: Schema.Types.ObjectId, ref, required: true });

const UserSchema = new Schema({
  name: { type: String, required: true, trim: true }, email: { type: String, required: true, unique: true, lowercase: true, index: true },
  passwordHash: { type: String, required: true, select: false }, role: { type: String, enum: ["ADMIN", "INSTRUCTOR", "STUDENT"], required: true, index: true },
  status: { type: String, enum: ["ACTIVE", "INVITED", "INACTIVE"], default: "ACTIVE" }, institutionId: oid("Institution"), cohortId: { type: Schema.Types.ObjectId, ref: "Cohort" },
  leetcodeUsername: String, enrollmentDate: Date, avatar: String,
  bio: String, phone: String, github: String, linkedin: String, meetLink: String,
  mustChangePassword: { type: Boolean, default: false }, passwordChangedAt: Date,
  resetTokenHash: { type: String, index: true, sparse: true, select: false }, resetTokenExpires: Date,
  emailNotifications: { type: Boolean, default: true },
  // Cohort-wide reminders and announcements by email. Unset until the person answers the question on their home page.
  emailReminders: { type: Boolean },
  // The person's private ntfy channel. Knowing it is enough to read their notifications, so it is never selected by default.
  ntfyTopic: { type: String, select: false },
  leetcode: { easy: Number, medium: Number, hard: Number, recentSlugs: [String], syncedAt: Date, error: String },
  calendarToken: { type: String, index: true, sparse: true, select: false },
  pushSubscriptions: { type: [{ endpoint: String, keys: { p256dh: String, auth: String } }], select: false }
}, opts);

const InstitutionSchema = new Schema({ name: { type: String, required: true }, slug: { type: String, required: true, unique: true }, settings: { attendanceTokenSeconds: { type: Number, default: 15 }, attendanceOpensBeforeMinutes: { type: Number, default: 15 }, lateAfterMinutes: { type: Number, default: 10 }, lateSubmissionDays: { type: Number, default: 0 }, latePenaltyPercent: { type: Number, default: 0 }, reminderHours: { type: Number, default: 24 }, staleReviewDays: { type: Number, default: 3 }, rubric: [{ key: String, label: String, max: Number }], points: { easy: { type: Number, default: 10 }, medium: { type: Number, default: 20 }, hard: { type: Number, default: 30 } } } }, opts);
// A subject the institution teaches. It owns a curriculum, a daily practice pool, and optionally its own rubric and level names.
const CourseSchema = new Schema({ institutionId: oid("Institution"), name: { type: String, required: true, trim: true }, description: String, rubric: [{ key: String, label: String, max: Number }], levelNames: [String] }, opts);
CourseSchema.index({ institutionId: 1, name: 1 }, { unique: true });
const CohortSchema = new Schema({ messagesOff: Boolean, officeHoursOff: Boolean, name: { type: String, required: true }, code: { type: String, required: true }, institutionId: oid("Institution"), courseId: { type: Schema.Types.ObjectId, ref: "Course", index: true }, startDate: Date, endDate: Date, status: { type: String, enum: ["ACTIVE", "UPCOMING", "COMPLETED"], default: "ACTIVE" }, instructorIds: [{ type: Schema.Types.ObjectId, ref: "User" }],
  // What a student types to ask to join. Random, unlike the short code, and can be replaced or switched off.
  joinCode: { type: String, unique: true, sparse: true }, joinOpen: { type: Boolean, default: true } }, opts);
// One note, video or practice question a student ticked off as done. `item` is the same key the activity log uses.
const LearnDoneSchema = new Schema({ institutionId: oid("Institution"), userId: oid("User"), moduleId: oid("Module"), item: { type: String, required: true } }, opts);
LearnDoneSchema.index({ userId: 1, moduleId: 1, item: 1 }, { unique: true });
export const LearnDone = models.LearnDone || model("LearnDone", LearnDoneSchema);
// A signed-in student who entered a join code and is waiting for staff to let them into the cohort.
const CohortRequestSchema = new Schema({ institutionId: oid("Institution"), cohortId: oid("Cohort"), userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true } }, opts);
CohortRequestSchema.index({ cohortId: 1, createdAt: 1 });
export const CohortRequest = models.CohortRequest || model("CohortRequest", CohortRequestSchema);
CohortSchema.index({ institutionId: 1, code: 1 }, { unique: true });

const ModuleSchema = new Schema({ institutionId: oid("Institution"), courseId: { type: Schema.Types.ObjectId, ref: "Course", index: true }, name: { type: String, required: true }, description: String, objectives: [String], order: { type: Number, required: true }, minimumVerified: { type: Number, default: 3, min: 1 }, status: { type: String, enum: ["DRAFT", "PUBLISHED"], default: "PUBLISHED" },
  // Learning material shown on the module's page: notes (a link or an uploaded file), YouTube videos and ungraded practice questions.
  notes: [{ title: { type: String, required: true }, url: { type: String, required: true }, kind: { type: String, enum: ["LINK", "FILE"], default: "LINK" }, addedBy: { type: Schema.Types.ObjectId, ref: "User" }, addedAt: { type: Date, default: Date.now } }],
  videos: [{ title: { type: String, required: true }, youtubeId: { type: String, required: true }, addedBy: { type: Schema.Types.ObjectId, ref: "User" }, addedAt: { type: Date, default: Date.now } }],
  practice: [{ title: { type: String, required: true }, url: String, difficulty: { type: String, enum: ["EASY", "MEDIUM", "HARD"], default: "EASY" } }] }, opts);
// Positions are unique within a course, so two courses can each have a module 1.
ModuleSchema.index({ institutionId: 1, courseId: 1, order: 1 }, { unique: true });

const SessionSchema = new Schema({ institutionId: oid("Institution"), cohortId: oid("Cohort"), moduleId: { type: Schema.Types.ObjectId, ref: "Module" }, instructorId: oid("User"), title: { type: String, required: true }, description: String, startsAt: { type: Date, required: true, index: true }, endsAt: { type: Date, required: true }, location: String, status: { type: String, enum: ["SCHEDULED", "COMPLETED", "CANCELLED", "RESCHEDULED"], default: "SCHEDULED" }, preparation: String, resources: [{ title: { type: String, required: true }, url: { type: String, required: true }, kind: { type: String, enum: ["LINK", "FILE"], default: "LINK" }, published: { type: Boolean, default: true } }] }, opts);

const AttendanceSchema = new Schema({ sessionId: oid("Session"), studentId: oid("User"), status: { type: String, enum: ["PRESENT", "LATE", "ABSENT", "EXCUSED"], required: true }, markedAt: { type: Date, default: Date.now }, source: { type: String, enum: ["QR", "MANUAL", "SYSTEM"], default: "QR" }, overrideReason: String }, opts);
AttendanceSchema.index({ sessionId: 1, studentId: 1 }, { unique: true });

const AssignmentSchema = new Schema({ institutionId: oid("Institution"), cohortId: oid("Cohort"), moduleId: oid("Module"), title: { type: String, required: true }, deadline: Date, instructions: String, audioRequired: { type: Boolean, default: false }, peerReview: { type: Boolean, default: false }, extensions: [{ studentId: { type: Schema.Types.ObjectId, ref: "User" }, deadline: Date, reason: String }], // kind says what a student hands in: code, a link to a project (a repository or a live site), or a written answer.
  problems: [{ title: String, url: String, difficulty: { type: String, enum: ["EASY", "MEDIUM", "HARD"] }, points: Number, kind: { type: String, enum: ["CODE", "LINK", "TEXT"], default: "CODE" },
    // Up to three hints a student can reveal one at a time, and the patterns the problem practises.
    hints: [String], tags: [String] }] }, opts);

const EvaluationFields = { marks: Number, comments: String, rubric: [{ key: String, label: String, score: Number, max: Number }], evaluatorId: { type: Schema.Types.ObjectId, ref: "User" }, evaluatedAt: Date };
// institutionId and cohortId are denormalized from the assignment so every query can be tenant- and cohort-scoped.
const SubmissionSchema = new Schema({ institutionId: oid("Institution"), cohortId: oid("Cohort"), assignmentId: oid("Assignment"), problemId: { type: Schema.Types.ObjectId, required: true }, studentId: oid("User"), language: { type: String, enum: ["JAVA", "CPP", "PYTHON", "JAVASCRIPT"] }, status: { type: String, enum: ["SUBMITTED", "AWAITING_PEER_REVIEW", "AWAITING_INSTRUCTOR_REVIEW", "APPROVED", "CHANGES_REQUESTED", "REJECTED", "RESUBMITTED"], default: "SUBMITTED" }, versions: [{ code: String, link: String, confidence: { type: String, enum: ["GUESSED", "UNSURE", "SURE"] }, explanation: String, leetcodeUrl: String, audioUrl: String, submittedAt: { type: Date, default: Date.now }, evaluation: EvaluationFields, comments: [{ line: Number, text: String, authorId: { type: Schema.Types.ObjectId, ref: "User" }, createdAt: { type: Date, default: Date.now } }] }], late: { type: Boolean, default: false }, evaluation: EvaluationFields, similarityFlags: [{ otherSubmissionId: Schema.Types.ObjectId, score: Number }] }, opts);
SubmissionSchema.index({ assignmentId: 1, problemId: 1, studentId: 1 }, { unique: true });
SubmissionSchema.index({ institutionId: 1, cohortId: 1, status: 1 });

const NotificationSchema = new Schema({ userId: oid("User"), title: String, message: String, type: { type: String }, link: String, readAt: Date }, opts);
NotificationSchema.index({ userId: 1, createdAt: -1 });

const UploadSchema = new Schema({ institutionId: oid("Institution"), ownerId: oid("User"), cohortId: { type: Schema.Types.ObjectId, ref: "Cohort" }, moduleId: { type: Schema.Types.ObjectId, ref: "Module" }, kind: { type: String, enum: ["AUDIO", "RESOURCE"], required: true }, key: { type: String, required: true }, filename: String, contentType: { type: String, required: true }, size: { type: Number, required: true } }, opts);

const PeerReviewSchema = new Schema({ institutionId: oid("Institution"), cohortId: oid("Cohort"), assignmentId: oid("Assignment"), submissionId: oid("Submission"), reviewerId: oid("User"), status: { type: String, enum: ["PENDING", "DONE"], default: "PENDING" }, rating: { type: Number, min: 1, max: 5 }, comments: String, completedAt: Date }, opts);
PeerReviewSchema.index({ submissionId: 1, reviewerId: 1 }, { unique: true });
PeerReviewSchema.index({ reviewerId: 1, status: 1 });

export const Institution = models.Institution || model("Institution", InstitutionSchema);
export const User = models.User || model("User", UserSchema);
export const Cohort = models.Cohort || model("Cohort", CohortSchema);
export const Module = models.Module || model("Module", ModuleSchema);
export const Session = models.Session || model("Session", SessionSchema);
export const Attendance = models.Attendance || model("Attendance", AttendanceSchema);
export const Assignment = models.Assignment || model("Assignment", AssignmentSchema);
export const Submission = models.Submission || model("Submission", SubmissionSchema);
export const Notification = models.Notification || model("Notification", NotificationSchema);
const AuditSchema = new Schema({ institutionId: oid("Institution"), actorId: oid("User"), actorName: String, action: { type: String, required: true, index: true }, targetType: String, targetId: Schema.Types.ObjectId, summary: String }, { timestamps: { createdAt: true, updatedAt: false } });
AuditSchema.index({ institutionId: 1, createdAt: -1 });

const PostSchema = new Schema({ institutionId: oid("Institution"), cohortId: oid("Cohort"), targetType: { type: String, enum: ["ASSIGNMENT", "SESSION"], required: true }, targetId: { type: Schema.Types.ObjectId, required: true }, parentId: { type: Schema.Types.ObjectId, ref: "Post" }, authorId: oid("User"), body: { type: String, required: true }, resolvedAt: Date }, opts);
PostSchema.index({ targetType: 1, targetId: 1, createdAt: 1 });

const AbsenceSchema = new Schema({ institutionId: oid("Institution"), cohortId: oid("Cohort"), sessionId: oid("Session"), studentId: oid("User"), reason: { type: String, required: true }, status: { type: String, enum: ["PENDING", "APPROVED", "DECLINED"], default: "PENDING" }, decidedBy: { type: Schema.Types.ObjectId, ref: "User" }, decidedAt: Date }, opts);
AbsenceSchema.index({ sessionId: 1, studentId: 1 }, { unique: true });

// One row per reminder already sent, so a recurring job never repeats itself.
const ReminderSchema = new Schema({ key: { type: String, required: true, unique: true }, createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 90 } });

// Short practice problems staff add to the pool; each cohort gets one per day, in rotation.
const PracticeSchema = new Schema({ institutionId: oid("Institution"), courseId: { type: Schema.Types.ObjectId, ref: "Course", index: true }, tags: [String], title: { type: String, required: true }, url: String, difficulty: { type: String, enum: ["EASY", "MEDIUM", "HARD"], default: "EASY" }, createdBy: { type: Schema.Types.ObjectId, ref: "User" } }, opts);
const DailySolveSchema = new Schema({ institutionId: oid("Institution"), cohortId: oid("Cohort"), studentId: oid("User"), day: { type: String, required: true }, practiceId: oid("Practice") }, opts);
DailySolveSchema.index({ studentId: 1, day: 1 }, { unique: true });
DailySolveSchema.index({ cohortId: 1, day: 1 });

export const Upload = models.Upload || model("Upload", UploadSchema);
export const PeerReview = models.PeerReview || model("PeerReview", PeerReviewSchema);
export const Audit = models.Audit || model("Audit", AuditSchema);
export const Post = models.Post || model("Post", PostSchema);
export const Absence = models.Absence || model("Absence", AbsenceSchema);
export const Reminder = models.Reminder || model("Reminder", ReminderSchema);
const QuizSchema = new Schema({
  institutionId: oid("Institution"), cohortId: oid("Cohort"), moduleId: { type: Schema.Types.ObjectId, ref: "Module" }, createdBy: oid("User"),
  title: { type: String, required: true }, instructions: String, timeLimitMinutes: Number, closesAt: Date,
  status: { type: String, enum: ["DRAFT", "PUBLISHED"], default: "DRAFT" },
  questions: [{ text: String, options: [String], answer: Number, points: { type: Number, default: 1 } }],
}, opts);
// One attempt per student. answers holds the chosen option for each question, -1 where none was chosen.
const QuizAttemptSchema = new Schema({ quizId: oid("Quiz"), studentId: oid("User"), institutionId: oid("Institution"), cohortId: oid("Cohort"), startedAt: { type: Date, required: true }, submittedAt: Date, answers: [Number], confidence: [Number], score: Number, total: Number, overtime: Boolean }, opts);
QuizAttemptSchema.index({ quizId: 1, studentId: 1 }, { unique: true });
export const Quiz = models.Quiz || model("Quiz", QuizSchema);
export const QuizAttempt = models.QuizAttempt || model("QuizAttempt", QuizAttemptSchema);
const AnnouncementSchema = new Schema({ institutionId: oid("Institution"), cohortId: { type: Schema.Types.ObjectId, ref: "Cohort", index: true }, authorId: oid("User"), title: { type: String, required: true }, body: { type: String, required: true }, pinned: { type: Boolean, default: false } }, opts);
export const Announcement = models.Announcement || model("Announcement", AnnouncementSchema);
// What a student did that no other record captures: signing in, opening a module, a note, a problem.
const ActivitySchema = new Schema({ institutionId: oid("Institution"), cohortId: { type: Schema.Types.ObjectId, ref: "Cohort" }, userId: oid("User"), type: { type: String, enum: ["LOGIN", "MODULE_VIEW", "MATERIAL_OPEN", "PROBLEM_OPEN"], required: true }, label: String, link: String, refId: String, at: { type: Date, default: Date.now } }, opts);
ActivitySchema.index({ userId: 1, at: -1 });
ActivitySchema.index({ institutionId: 1, type: 1, refId: 1 });
const HintUseSchema = new Schema({ institutionId: oid("Institution"), studentId: oid("User"), assignmentId: oid("Assignment"), problemId: { type: Schema.Types.ObjectId, required: true }, count: { type: Number, default: 0 } }, opts);
HintUseSchema.index({ studentId: 1, assignmentId: 1, problemId: 1 }, { unique: true });
// An approved problem coming back for another go from memory. stage 0, 1, 2 = due 3, 7 and 21 days after the last success.
const RevisionSchema = new Schema({ institutionId: oid("Institution"), cohortId: oid("Cohort"), studentId: oid("User"), assignmentId: oid("Assignment"), problemId: { type: Schema.Types.ObjectId, required: true }, title: String, url: String, stage: { type: Number, default: 0 }, dueAt: { type: Date, required: true }, doneAt: Date, history: [{ at: Date, remembered: Boolean }] }, opts);
RevisionSchema.index({ studentId: 1, assignmentId: 1, problemId: 1 }, { unique: true });
const MistakeSchema = new Schema({ institutionId: oid("Institution"), cohortId: { type: Schema.Types.ObjectId, ref: "Cohort" }, studentId: oid("User"), submissionId: { type: Schema.Types.ObjectId, ref: "Submission" }, problemTitle: String, category: { type: String, required: true }, note: { type: String, required: true } }, opts);
MistakeSchema.index({ studentId: 1, createdAt: -1 });
const MockRoundSchema = new Schema({ institutionId: oid("Institution"), cohortId: oid("Cohort"), createdBy: oid("User"), title: { type: String, required: true }, dueAt: Date, notes: String,
  pairs: [{ a: { type: Schema.Types.ObjectId, ref: "User" }, b: { type: Schema.Types.ObjectId, ref: "User" }, c: { type: Schema.Types.ObjectId, ref: "User" } }],
  feedback: [{ from: { type: Schema.Types.ObjectId, ref: "User" }, to: { type: Schema.Types.ObjectId, ref: "User" }, problemSolving: Number, communication: Number, code: Number, comment: String, at: Date }] }, opts);
// week is the index from engage.weekIndex, so there is one answer per student per week.
const PulseSchema = new Schema({ institutionId: oid("Institution"), cohortId: oid("Cohort"), studentId: oid("User"), week: { type: Number, required: true }, difficulty: { type: Number, min: 1, max: 5, required: true }, confidence: { type: Number, min: 1, max: 5, required: true }, note: String }, opts);
PulseSchema.index({ studentId: 1, week: 1 }, { unique: true });
export const Activity = models.Activity || model("Activity", ActivitySchema);
export const HintUse = models.HintUse || model("HintUse", HintUseSchema);
export const Revision = models.Revision || model("Revision", RevisionSchema);
export const Mistake = models.Mistake || model("Mistake", MistakeSchema);
export const MockRound = models.MockRound || model("MockRound", MockRoundSchema);
export const Pulse = models.Pulse || model("Pulse", PulseSchema);
// One tap after a class: 3 = clear, 2 = partly, 1 = lost. One answer per student per session.
const SessionFeedbackSchema = new Schema({ institutionId: oid("Institution"), cohortId: oid("Cohort"), sessionId: oid("Session"), studentId: oid("User"), rating: { type: Number, min: 1, max: 3, required: true }, note: String }, opts);
SessionFeedbackSchema.index({ sessionId: 1, studentId: 1 }, { unique: true });
export const SessionFeedback = models.SessionFeedback || model("SessionFeedback", SessionFeedbackSchema);
// A curated list of problems ("Amazon arrays") that students tick through at their own pace.
const SheetSchema = new Schema({ institutionId: oid("Institution"), title: { type: String, required: true }, tag: String, description: String, status: { type: String, enum: ["DRAFT", "PUBLISHED"], default: "PUBLISHED" }, createdBy: oid("User"), problems: [{ title: { type: String, required: true }, url: String, topic: String, difficulty: { type: String, enum: ["EASY", "MEDIUM", "HARD"], default: "MEDIUM" } }] }, opts);
SheetSchema.index({ institutionId: 1, createdAt: -1 });
export const Sheet = models.Sheet || model("Sheet", SheetSchema);
const SheetDoneSchema = new Schema({ institutionId: oid("Institution"), sheetId: oid("Sheet"), userId: oid("User"), problemId: { type: Schema.Types.ObjectId, required: true } }, opts);
SheetDoneSchema.index({ userId: 1, sheetId: 1, problemId: 1 }, { unique: true });
SheetDoneSchema.index({ sheetId: 1 });
export const SheetDone = models.SheetDone || model("SheetDone", SheetDoneSchema);
// A student's own study board: small tasks, or an assignment or module notes they picked to work on.
const StudyTaskSchema = new Schema({ institutionId: oid("Institution"), userId: oid("User"), title: { type: String, required: true }, kind: { type: String, enum: ["TASK", "ASSIGNMENT", "NOTES"], default: "TASK" }, refId: Schema.Types.ObjectId, status: { type: String, enum: ["TODO", "DOING", "DONE"], default: "TODO" }, minutes: { type: Number, default: 0 }, doneAt: Date }, opts);
StudyTaskSchema.index({ userId: 1, status: 1 });
export const StudyTask = models.StudyTask || model("StudyTask", StudyTaskSchema);
// Who is in a focus block right now. One row per student. A finished block waits here until its minutes are credited.
const StudyFocusSchema = new Schema({ institutionId: oid("Institution"), userId: { ...oid("User"), unique: true }, taskId: { type: Schema.Types.ObjectId, ref: "StudyTask" }, kind: { type: String, enum: ["TASK", "ASSIGNMENT", "NOTES"], default: "TASK" }, minutes: Number, startedAt: Date, endsAt: Date }, opts);
StudyFocusSchema.index({ startedAt: 1 }, { expireAfterSeconds: 30 * 86_400 });
StudyFocusSchema.index({ institutionId: 1, endsAt: 1 });
export const StudyFocus = models.StudyFocus || model("StudyFocus", StudyFocusSchema, "studyblocks");
export const Course = models.Course || model("Course", CourseSchema);
export const Practice = models.Practice || model("Practice", PracticeSchema);
export const DailySolve = models.DailySolve || model("DailySolve", DailySolveSchema);
export type Role = "ADMIN" | "INSTRUCTOR" | "STUDENT";
export type Id = Types.ObjectId;

// A private note between one student and one member of staff. A conversation is the pair, not a document of its own.
const DirectMessageSchema = new Schema({ institutionId: oid("Institution"), studentId: oid("User"), staffId: oid("User"), fromId: oid("User"), body: { type: String, required: true }, readAt: Date, deliveredAt: Date }, opts);
DirectMessageSchema.index({ studentId: 1, staffId: 1, createdAt: 1 });
export const DirectMessage = models.DirectMessage || model("DirectMessage", DirectMessageSchema);
// "Is writing to you right now": one short-lived row per pair, which the database clears by itself.
const TypingSchema = new Schema({ fromId: oid("User"), toId: oid("User"), at: { type: Date, required: true } });
TypingSchema.index({ fromId: 1, toId: 1 }, { unique: true });
TypingSchema.index({ at: 1 }, { expireAfterSeconds: 60 });
export const Typing = models.Typing || model("Typing", TypingSchema);

// One bookable one-to-one slot. Free while studentId is unset.
const OfficeSlotSchema = new Schema({ institutionId: oid("Institution"), instructorId: oid("User"), startsAt: { type: Date, required: true, index: true }, minutes: { type: Number, required: true }, location: String, studentId: { type: Schema.Types.ObjectId, ref: "User" }, topic: String, bookedAt: Date }, opts);
OfficeSlotSchema.index({ instructorId: 1, startsAt: 1 }, { unique: true });
export const OfficeSlot = models.OfficeSlot || model("OfficeSlot", OfficeSlotSchema);

// A key an outside system (an ERP) uses to read data. Only its hash is stored; the key itself is shown once.
const ApiKeySchema = new Schema({ institutionId: oid("Institution"), name: { type: String, required: true }, prefix: { type: String, required: true }, hash: { type: String, required: true, unique: true }, createdBy: oid("User"), lastUsedAt: Date, revokedAt: Date }, opts);
ApiKeySchema.index({ institutionId: 1, createdAt: -1 });
export const ApiKey = models.ApiKey || model("ApiKey", ApiKeySchema);
