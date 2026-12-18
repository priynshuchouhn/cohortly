import type { z } from "zod";
import { connectDb } from "./db";
import { Module, Quiz, QuizAttempt } from "./models";
import type { SessionUser } from "./auth";
import { HttpError, forbidden, notFound } from "./http";
import { audit } from "./audit";
import { courseFor } from "./courses";
import { requireCohortAccess } from "./manage";
import { notifyCohortStudents } from "./notify";
import { staffCohortIds } from "./services";
import type { quizAnswersSchema, quizPatchSchema, quizSchema } from "./validation";

/** Extra seconds allowed after the timer runs out, to cover a slow connection. */
export const GRACE_SECONDS = 30;

type Question = { _id: unknown; text: string; options: string[]; answer: number; points: number };
type QuizDoc = { _id: unknown; title: string; instructions?: string; cohortId: unknown; moduleId?: unknown; status: string; timeLimitMinutes?: number; closesAt?: Date; questions: Question[] };

export const quizTotal = (quiz: { questions: { points: number }[] }) => quiz.questions.reduce((n, q) => n + (q.points ?? 1), 0);

/** Marks a set of answers. An unanswered question is -1 and scores nothing. */
export function gradeQuiz(questions: { answer: number; points: number }[], answers: number[]) {
  let score = 0;
  const correct = questions.map((q, i) => {
    const right = answers[i] === q.answer;
    if (right) score += q.points ?? 1;
    return right;
  });
  return { score, total: quizTotal({ questions }), correct };
}

/** When an attempt that started at `startedAt` must be in, or null if the quiz is untimed and open-ended. */
export function attemptDeadline(quiz: { timeLimitMinutes?: number; closesAt?: Date | null }, startedAt: Date) {
  const byTimer = quiz.timeLimitMinutes ? startedAt.getTime() + quiz.timeLimitMinutes * 60_000 : Infinity;
  const byClose = quiz.closesAt ? new Date(quiz.closesAt).getTime() : Infinity;
  const at = Math.min(byTimer, byClose);
  return Number.isFinite(at) ? new Date(at) : null;
}

async function moduleInCourse(user: SessionUser, cohortId: string, moduleId?: string) {
  if (!moduleId) return;
  const course = await courseFor(user.institutionId, cohortId);
  if (!(await Module.exists({ _id: moduleId, institutionId: user.institutionId, courseId: course._id }))) throw new HttpError(400, `Pick a module from this cohort's course, ${course.name}`);
}

export async function createQuiz(user: SessionUser, input: z.infer<typeof quizSchema>) {
  await connectDb();
  await requireCohortAccess(user, input.cohortId);
  await moduleInCourse(user, input.cohortId, input.moduleId || undefined);
  for (const q of input.questions) if (q.answer >= q.options.length) throw new HttpError(400, `Mark the correct option for "${q.text.slice(0, 40)}"`);
  const quiz = await Quiz.create({ ...input, moduleId: input.moduleId || undefined, status: "DRAFT", institutionId: user.institutionId, createdBy: user.id });
  await audit(user, { action: "quiz.create", targetType: "Quiz", targetId: quiz._id, summary: `Created quiz "${input.title}" (${input.questions.length} questions)` });
  return quiz;
}

async function staffQuiz(user: SessionUser, id: string) {
  await connectDb();
  const quiz = await Quiz.findOne({ _id: id, institutionId: user.institutionId });
  if (!quiz) throw notFound("Quiz");
  const allowed = await staffCohortIds(user);
  if (allowed && !allowed.includes(String(quiz.cohortId))) throw forbidden();
  return quiz;
}

export async function updateQuiz(user: SessionUser, id: string, input: z.infer<typeof quizPatchSchema>) {
  const quiz = await staffQuiz(user, id);
  const publishing = input.status === "PUBLISHED" && quiz.status !== "PUBLISHED";
  for (const key of ["title", "instructions", "status"] as const) if (input[key] !== undefined) quiz.set(key, input[key]);
  if (input.timeLimitMinutes !== undefined) quiz.set("timeLimitMinutes", input.timeLimitMinutes ?? undefined);
  if (input.closesAt !== undefined) quiz.set("closesAt", input.closesAt ?? undefined);
  await quiz.save();
  if (publishing) await notifyCohortStudents(user.institutionId, String(quiz.cohortId), { type: "QUIZ", title: `New quiz: ${quiz.title}`, message: `${quiz.questions.length} questions${quiz.timeLimitMinutes ? `, ${quiz.timeLimitMinutes} minutes` : ""}.`, link: `/quizzes/${quiz._id}` });
  await audit(user, { action: "quiz.update", targetType: "Quiz", targetId: quiz._id, summary: `${publishing ? "Published" : "Edited"} quiz "${quiz.title}"` });
  return quiz;
}

export async function removeQuiz(user: SessionUser, id: string) {
  const quiz = await staffQuiz(user, id);
  await QuizAttempt.deleteMany({ quizId: quiz._id });
  await quiz.deleteOne();
  await audit(user, { action: "quiz.remove", targetType: "Quiz", targetId: quiz._id, summary: `Deleted quiz "${quiz.title}" and its attempts` });
}

async function studentQuiz(user: SessionUser, id: string): Promise<QuizDoc> {
  await connectDb();
  if (user.role !== "STUDENT" || !user.cohortId) throw forbidden();
  const quiz = await Quiz.findOne({ _id: id, institutionId: user.institutionId, cohortId: user.cohortId, status: "PUBLISHED" }).lean();
  if (!quiz) throw notFound("Quiz");
  return quiz as QuizDoc;
}

/** What a student is sent while the quiz is open: never which option is correct. */
const paper = (quiz: QuizDoc) => quiz.questions.map(q => ({ id: String(q._id), text: q.text, options: q.options, points: q.points ?? 1 }));

/** Starts the one attempt a student gets, or returns the one already running. */
export async function startQuiz(user: SessionUser, id: string) {
  const quiz = await studentQuiz(user, id);
  let attempt = await QuizAttempt.findOne({ quizId: quiz._id, studentId: user.id });
  if (attempt?.submittedAt) throw new HttpError(409, "You have already taken this quiz");
  if (!attempt) {
    if (quiz.closesAt && new Date(quiz.closesAt).getTime() <= Date.now()) throw new HttpError(409, "This quiz has closed");
    try {
      attempt = await QuizAttempt.create({ quizId: quiz._id, studentId: user.id, institutionId: user.institutionId, cohortId: user.cohortId, startedAt: new Date() });
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      attempt = await QuizAttempt.findOne({ quizId: quiz._id, studentId: user.id });
    }
  }
  return { questions: paper(quiz), startedAt: attempt.startedAt, deadline: attemptDeadline(quiz, attempt.startedAt) };
}

/** Marks the attempt. Answers that arrive after the time limit (plus a short grace) are not counted. */
export async function submitQuiz(user: SessionUser, id: string, input: z.infer<typeof quizAnswersSchema>) {
  const quiz = await studentQuiz(user, id);
  const attempt = await QuizAttempt.findOne({ quizId: quiz._id, studentId: user.id });
  if (!attempt) throw new HttpError(409, "Start the quiz first");
  if (attempt.submittedAt) throw new HttpError(409, "You have already taken this quiz");
  const deadline = attemptDeadline(quiz, attempt.startedAt);
  const overtime = !!deadline && Date.now() > deadline.getTime() + GRACE_SECONDS * 1000;
  const answers = quiz.questions.map((_, i) => (overtime ? -1 : input.answers[i] ?? -1));
  const { score, total } = gradeQuiz(quiz.questions, answers);
  attempt.set({ answers, confidence: quiz.questions.map((_, i) => input.confidence?.[i] ?? -1), score, total, overtime, submittedAt: new Date() });
  await attempt.save();
  return { score, total, overtime };
}

/** A finished attempt with the right answers, for the student's review. */
export function reviewOf(quiz: { questions: Question[] }, answers: number[]) {
  return quiz.questions.map((q, i) => ({ text: q.text, options: q.options, answer: q.answer, chosen: answers[i] ?? -1, points: q.points ?? 1 }));
}
