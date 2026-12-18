import { redirect } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Modal } from "@/components/modal";
import { ApiForm } from "@/components/api-form";
import { ActionButton } from "@/components/action-button";
import { QuizBuilder } from "@/components/quiz-builder";
import { DateTimeInput, LocalTime } from "@/components/date-time-input";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { listCourses } from "@/lib/courses";
import { Cohort, Module, Quiz, QuizAttempt } from "@/lib/models";
import { quizTotal } from "@/lib/quiz";
import { staffCohortIds } from "@/lib/services";

export const dynamic = "force-dynamic";

type Row = { _id: unknown; title: string; status: string; timeLimitMinutes?: number; closesAt?: Date; questions: { points: number }[]; cohortId?: { _id: unknown; name?: string }; moduleId?: { name?: string } };
type Attempt = { quizId: unknown; studentId: unknown; submittedAt?: Date; score?: number; total?: number };
type Option = { _id: unknown; name: string };

export default async function Quizzes() {
  const me = await currentUser();
  if (!me) redirect("/login");
  await connectDb();
  const student = me.role === "STUDENT";
  const institution = { institutionId: me.institutionId };
  const allowed = student ? null : await staffCohortIds(me);
  const query: Record<string, unknown> = student
    ? { ...institution, cohortId: me.cohortId ?? null, status: "PUBLISHED" }
    : { ...institution, ...(allowed ? { cohortId: { $in: allowed } } : {}) };
  const quizzes: Row[] = await Quiz.find(query).select("-questions.answer").populate("cohortId", "name").populate("moduleId", "name").sort({ createdAt: -1 }).lean();
  const ids = quizzes.map(q => q._id);
  const attempts: Attempt[] = await QuizAttempt.find({ quizId: { $in: ids }, ...(student ? { studentId: me.id } : { submittedAt: { $exists: true } }) }).select("quizId studentId submittedAt score total").lean();
  const byQuiz = new Map<string, Attempt[]>();
  for (const a of attempts) byQuiz.set(String(a.quizId), [...(byQuiz.get(String(a.quizId)) ?? []), a]);

  const [cohorts, modules]: [Option[], Option[]] = student ? [[], []] : await Promise.all([
    Cohort.find(allowed ? { ...institution, _id: { $in: allowed } } : institution).select("name").sort({ name: 1 }).lean(),
    listCourses(me.institutionId).then(async courses => (await Module.find(institution).select("name courseId").sort({ courseId: 1, order: 1 }).lean()).map((m: { _id: unknown; name: string; courseId?: unknown }) => ({ _id: m._id, name: courses.length > 1 ? `${m.name} (${courses.find(c => String(c._id) === String(m.courseId))?.name ?? "course"})` : m.name }))),
  ]);
  const now = new Date().getTime();

  return (
    <>
      <PageHeader
        title="Quizzes"
        subtitle={student ? "Short multiple-choice checks. Each one can be taken once and is marked straight away." : "Multiple-choice checks that mark themselves. Publish one when it is ready for students."}
        action={!student && cohorts.length > 0 && (
          <Modal label="New quiz" title="New quiz">
            <ApiForm action="/api/quizzes" submitLabel="Save as draft" success="Quiz saved as a draft. Publish it when you are ready.">
              <label className="field">Title<input name="title" minLength={3} maxLength={120} required placeholder="Arrays and hashing check" /></label>
              <div className="form-row">
                <label className="field">Cohort<select name="cohortId" required>{cohorts.map(c => <option key={String(c._id)} value={String(c._id)}>{c.name}</option>)}</select></label>
                <label className="field">Module <span className="optional">optional</span><select name="moduleId" defaultValue=""><option value="">None</option>{modules.map(m => <option key={String(m._id)} value={String(m._id)}>{m.name}</option>)}</select></label>
              </div>
              <div className="form-row">
                <label className="field">Time limit in minutes <span className="optional">optional</span><input name="timeLimitMinutes" type="number" min={1} max={300} placeholder="No limit" /></label>
                <label className="field">Closes <span className="optional">optional</span><DateTimeInput name="closesAt" /></label>
              </div>
              <label className="field">Instructions <span className="optional">optional</span><textarea name="instructions" rows={2} maxLength={2000} /></label>
              <QuizBuilder name="questions" />
            </ApiForm>
          </Modal>
        )}
      />
      {quizzes.length === 0 && <div className="panel empty"><h2>No quizzes yet</h2><p>{student ? "When your instructor publishes a quiz, it will appear here." : "Use New quiz to write a few multiple-choice questions. Students get their score as soon as they submit."}</p></div>}
      <div className="stack">
        {quizzes.map(q => {
          const mine = byQuiz.get(String(q._id)) ?? [];
          const attempt = student ? mine[0] : undefined;
          const closed = !!q.closesAt && new Date(q.closesAt).getTime() <= now;
          const total = quizTotal(q);
          const average = mine.length ? Math.round((mine.reduce((n, a) => n + (a.total ? (a.score ?? 0) / a.total : 0), 0) / mine.length) * 100) : null;
          return (
            <article className="panel" key={String(q._id)}>
              <div className="panel-head">
                <h2><Link href={`/quizzes/${q._id}`}>{q.title}</Link></h2>
                {student
                  ? attempt?.submittedAt ? <span className="pill">{attempt.score} of {attempt.total}</span>
                    : closed ? <span className="pill grey">closed</span>
                    : attempt ? <span className="pill amber">in progress</span> : <span className="pill blue">not taken</span>
                  : <span className={`pill ${q.status === "PUBLISHED" ? (closed ? "grey" : "") : "amber"}`}>{q.status === "PUBLISHED" ? (closed ? "closed" : "published") : "draft"}</span>}
              </div>
              <p className="meta">
                {!student && <span>{q.cohortId?.name}</span>}
                {q.moduleId?.name && <span>{q.moduleId.name}</span>}
                <span>{q.questions.length} {q.questions.length === 1 ? "question" : "questions"} · {total} {total === 1 ? "point" : "points"}</span>
                <span>{q.timeLimitMinutes ? `${q.timeLimitMinutes} min` : "No time limit"}</span>
                {q.closesAt && <span>{closed ? "Closed" : "Closes"} <LocalTime value={new Date(q.closesAt).toISOString()} /></span>}
                {!student && q.status === "PUBLISHED" && <span>{mine.length} taken{average !== null ? ` · average ${average}%` : ""}</span>}
              </p>
              <p className="actions" style={{ margin: "10px 0 0", display: "flex", gap: 10, flexWrap: "wrap" }}>
                {student
                  ? <Link className={attempt?.submittedAt || closed ? "button secondary" : "button"} href={`/quizzes/${q._id}`}>{attempt?.submittedAt ? "See your answers" : closed ? "View" : attempt ? "Continue" : "Take quiz"}</Link>
                  : <>
                    <Link className="button secondary" href={`/quizzes/${q._id}`}>{q.status === "PUBLISHED" ? "Results" : "Preview"}</Link>
                    {q.status === "DRAFT"
                      ? <ActionButton action={`/api/quizzes/${q._id}`} method="PATCH" body={{ status: "PUBLISHED" }} label="Publish" className="button" confirm={`Publish "${q.title}"? Students in ${q.cohortId?.name ?? "the cohort"} will be told.`} success="Published" />
                      : <ActionButton action={`/api/quizzes/${q._id}`} method="PATCH" body={{ status: "DRAFT" }} label="Unpublish" success="Moved back to draft" />}
                    <ActionButton action={`/api/quizzes/${q._id}`} method="DELETE" label="Delete" className="plain-button link" confirm={`Delete "${q.title}"${mine.length ? ` and its ${mine.length} results` : ""}? This cannot be undone.`} success="Quiz deleted" />
                  </>}
              </p>
            </article>
          );
        })}
      </div>
    </>
  );
}
