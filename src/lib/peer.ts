import type { z } from "zod";
import { connectDb } from "./db";
import { PeerReview, Submission, User } from "./models";
import type { SessionUser } from "./auth";
import { HttpError, notFound } from "./http";
import { notify } from "./notify";
import { submissionScope } from "./services";
import type { peerReviewSchema } from "./validation";

type SubmissionRef = { _id: unknown; institutionId: unknown; cohortId: unknown; assignmentId: unknown; problemId: unknown; studentId: unknown };

/**
 * Picks a classmate to review a submission. Classmates who have already attempted the same
 * problem are preferred, then whoever has the fewest reviews on this assignment.
 */
export async function assignPeerReviewer(submission: SubmissionRef, exclude: string[] = []) {
  await connectDb();
  const [classmates, attempted, existing] = await Promise.all([
    User.find({ institutionId: submission.institutionId, cohortId: submission.cohortId, role: "STUDENT", status: "ACTIVE", _id: { $ne: submission.studentId } }).distinct("_id"),
    Submission.find({ assignmentId: submission.assignmentId, problemId: submission.problemId }).distinct("studentId"),
    PeerReview.find({ assignmentId: submission.assignmentId }).select("reviewerId submissionId").lean(),
  ]);
  const solved = new Set(attempted.map(String));
  const load = new Map<string, number>();
  const taken = new Set(exclude);
  for (const r of existing) {
    load.set(String(r.reviewerId), (load.get(String(r.reviewerId)) ?? 0) + 1);
    if (String(r.submissionId) === String(submission._id)) taken.add(String(r.reviewerId));
  }
  const candidates = classmates.map(String).filter((id: string) => !taken.has(id))
    .map((id: string) => ({ id, solved: solved.has(id) ? 1 : 0, load: load.get(id) ?? 0, tie: Math.random() }))
    .sort((a: { solved: number; load: number; tie: number }, b: { solved: number; load: number; tie: number }) => b.solved - a.solved || a.load - b.load || a.tie - b.tie);
  if (!candidates.length) return null;
  const review = await PeerReview.create({
    institutionId: submission.institutionId, cohortId: submission.cohortId, assignmentId: submission.assignmentId, submissionId: submission._id, reviewerId: candidates[0].id,
  });
  await notify([candidates[0].id], { type: "PEER_REVIEW", title: "A classmate's solution needs your review", link: `/submissions/${submission._id}` });
  return review;
}

export async function completePeerReview(user: SessionUser, id: string, input: z.infer<typeof peerReviewSchema>) {
  await connectDb();
  const review = await PeerReview.findOneAndUpdate(
    { _id: id, reviewerId: user.id, status: "PENDING" },
    { status: "DONE", rating: input.rating, comments: input.comments, completedAt: new Date() },
    { returnDocument: "after" }
  );
  if (!review) throw notFound("Review");
  // Once no peer review is outstanding, the submission moves on to the instructor.
  if (!(await PeerReview.exists({ submissionId: review.submissionId, status: "PENDING" }))) {
    await Submission.updateOne({ _id: review.submissionId, status: "AWAITING_PEER_REVIEW" }, { status: "AWAITING_INSTRUCTOR_REVIEW" });
  }
  const submission = await Submission.findById(review.submissionId).select("studentId").lean();
  if (submission) await notify([submission.studentId], { type: "PEER_REVIEW", title: "A classmate reviewed your solution", message: input.comments, link: `/submissions/${review.submissionId}` });
  return review;
}

/** Staff action: hand a pending review to a different classmate. */
export async function reassignPeerReview(user: SessionUser, id: string) {
  await connectDb();
  const review = await PeerReview.findOne({ _id: id, institutionId: user.institutionId, status: "PENDING" });
  if (!review) throw notFound("Review");
  const submission = await Submission.findOne({ _id: review.submissionId, ...(await submissionScope(user)) });
  if (!submission) throw notFound("Review");
  const replacement = await assignPeerReviewer(submission, [String(review.reviewerId)]);
  if (!replacement) throw new HttpError(409, "No other classmate is available to review this");
  await review.deleteOne();
  return replacement;
}
