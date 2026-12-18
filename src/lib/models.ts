import { Schema, model, models, Types } from "mongoose";

const opts = { timestamps: true };
const oid = (ref: string) => ({ type: Schema.Types.ObjectId, ref, required: true });

const UserSchema = new Schema({
  name: { type: String, required: true, trim: true }, email: { type: String, required: true, unique: true, lowercase: true, index: true },
  passwordHash: { type: String, required: true, select: false }, role: { type: String, enum: ["ADMIN", "INSTRUCTOR", "STUDENT"], required: true, index: true },
  status: { type: String, enum: ["ACTIVE", "INVITED", "INACTIVE"], default: "ACTIVE" }, institutionId: oid("Institution"), cohortId: { type: Schema.Types.ObjectId, ref: "Cohort" },
  leetcodeUsername: String, enrollmentDate: Date, avatar: String,
  mustChangePassword: { type: Boolean, default: false }, passwordChangedAt: Date,
  leetcode: { easy: Number, medium: Number, hard: Number, recentSlugs: [String], syncedAt: Date, error: String }
}, opts);

const InstitutionSchema = new Schema({ name: { type: String, required: true }, slug: { type: String, required: true, unique: true }, settings: { attendanceTokenSeconds: { type: Number, default: 15 }, points: { easy: { type: Number, default: 10 }, medium: { type: Number, default: 20 }, hard: { type: Number, default: 30 } } } }, opts);
const CohortSchema = new Schema({ name: { type: String, required: true }, code: { type: String, required: true }, institutionId: oid("Institution"), startDate: Date, endDate: Date, status: { type: String, enum: ["ACTIVE", "UPCOMING", "COMPLETED"], default: "ACTIVE" }, instructorIds: [{ type: Schema.Types.ObjectId, ref: "User" }] }, opts);
CohortSchema.index({ institutionId: 1, code: 1 }, { unique: true });

const ModuleSchema = new Schema({ institutionId: oid("Institution"), name: { type: String, required: true }, description: String, objectives: [String], order: { type: Number, required: true }, minimumVerified: { type: Number, default: 3, min: 1 }, status: { type: String, enum: ["DRAFT", "PUBLISHED"], default: "PUBLISHED" } }, opts);
ModuleSchema.index({ institutionId: 1, order: 1 }, { unique: true });

const SessionSchema = new Schema({ institutionId: oid("Institution"), cohortId: oid("Cohort"), moduleId: { type: Schema.Types.ObjectId, ref: "Module" }, instructorId: oid("User"), title: { type: String, required: true }, description: String, startsAt: { type: Date, required: true, index: true }, endsAt: { type: Date, required: true }, location: String, status: { type: String, enum: ["SCHEDULED", "COMPLETED", "CANCELLED", "RESCHEDULED"], default: "SCHEDULED" }, preparation: String, resources: [{ title: { type: String, required: true }, url: { type: String, required: true }, kind: { type: String, enum: ["LINK", "FILE"], default: "LINK" }, published: { type: Boolean, default: true } }] }, opts);

const AttendanceSchema = new Schema({ sessionId: oid("Session"), studentId: oid("User"), status: { type: String, enum: ["PRESENT", "LATE", "ABSENT"], required: true }, markedAt: { type: Date, default: Date.now }, source: { type: String, enum: ["QR", "MANUAL", "SYSTEM"], default: "QR" }, overrideReason: String }, opts);
AttendanceSchema.index({ sessionId: 1, studentId: 1 }, { unique: true });

const AssignmentSchema = new Schema({ institutionId: oid("Institution"), cohortId: oid("Cohort"), moduleId: oid("Module"), title: { type: String, required: true }, deadline: Date, instructions: String, audioRequired: { type: Boolean, default: false }, peerReview: { type: Boolean, default: false }, problems: [{ title: String, url: String, difficulty: { type: String, enum: ["EASY", "MEDIUM", "HARD"] }, points: Number }] }, opts);

const EvaluationFields = { marks: Number, comments: String, evaluatorId: { type: Schema.Types.ObjectId, ref: "User" }, evaluatedAt: Date };
// institutionId and cohortId are denormalized from the assignment so every query can be tenant- and cohort-scoped.
const SubmissionSchema = new Schema({ institutionId: oid("Institution"), cohortId: oid("Cohort"), assignmentId: oid("Assignment"), problemId: { type: Schema.Types.ObjectId, required: true }, studentId: oid("User"), language: { type: String, enum: ["JAVA", "CPP", "PYTHON", "JAVASCRIPT"], required: true }, status: { type: String, enum: ["SUBMITTED", "AWAITING_PEER_REVIEW", "AWAITING_INSTRUCTOR_REVIEW", "APPROVED", "CHANGES_REQUESTED", "REJECTED", "RESUBMITTED"], default: "SUBMITTED" }, versions: [{ code: String, explanation: String, leetcodeUrl: String, audioUrl: String, submittedAt: { type: Date, default: Date.now }, evaluation: EvaluationFields }], evaluation: EvaluationFields, similarityFlags: [{ otherSubmissionId: Schema.Types.ObjectId, score: Number }] }, opts);
SubmissionSchema.index({ assignmentId: 1, problemId: 1, studentId: 1 }, { unique: true });
SubmissionSchema.index({ institutionId: 1, cohortId: 1, status: 1 });

const NotificationSchema = new Schema({ userId: oid("User"), title: String, message: String, type: { type: String }, link: String, readAt: Date }, opts);
NotificationSchema.index({ userId: 1, createdAt: -1 });

const UploadSchema = new Schema({ institutionId: oid("Institution"), ownerId: oid("User"), cohortId: { type: Schema.Types.ObjectId, ref: "Cohort" }, kind: { type: String, enum: ["AUDIO", "RESOURCE"], required: true }, key: { type: String, required: true }, filename: String, contentType: { type: String, required: true }, size: { type: Number, required: true } }, opts);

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
export const Upload = models.Upload || model("Upload", UploadSchema);
export const PeerReview = models.PeerReview || model("PeerReview", PeerReviewSchema);
export type Role = "ADMIN" | "INSTRUCTOR" | "STUDENT";
export type Id = Types.ObjectId;
