import { notFound, redirect } from "next/navigation";
import { isValidObjectId } from "mongoose";
import { PageHeader } from "@/components/page-header";
import { QuizRunner } from "@/components/quiz-runner";
import { LocalTime } from "@/components/date-time-input";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Quiz, QuizAttempt, User } from "@/lib/models";
import { quizTotal, reviewOf } from "@/lib/quiz";
import { staffCohortIds } from "@/lib/services";

export const dynamic = "force-dynamic";

type Question = { _id: unknown; text: string; options: string[]; answer: number; points: number };
type Review = { text: string; options: string[]; answer: number; chosen: number; points: number };

type Picks = { counts: number[]; blank: number; sureWrong: number; total: number };

function Answers({ items, stats, picks }: { items: Review[]; stats?: number[]; picks?: Picks[] }) {
  return (
    <div className="quiz">
      {items.map((q, i) => (
        <section className="panel quiz-question" key={i}>
          <h2 style={{ fontSize: 14, margin: 0, color: "var(--muted)" }}>Question {i + 1} · {q.points} {q.points === 1 ? "point" : "points"}{stats ? ` · ${stats[i]}% got this right` : ""}</h2>
          <p className="prose">{q.text}</p>
          {q.options.map((option, j) => {
            const right = j === q.answer;
            const wrong = !stats && j === q.chosen && !right;
            return (
              <div className={`choice static${right ? " right" : wrong ? " wrong" : ""}`} key={j}>
                <span>{option}</span>
                {picks?.[i]?.total ? <span className="mark pick">{picks[i].counts[j] ?? 0} picked · {Math.round(((picks[i].counts[j] ?? 0) / picks[i].total) * 100)}%</span> : null}
                {right && <span className="mark">{!stats && q.chosen === j ? "Your answer · correct" : "Correct answer"}</span>}
                {wrong && <span className="mark">Your answer</span>}
              </div>
            );
          })}
          {!stats && q.chosen < 0 && <p className="metric-note" style={{ margin: 0 }}>You did not answer this one.</p>}
          {picks?.[i]?.total ? (() => {
            const p = picks[i];
            const wrong = p.counts.map((n, j) => ({ n, j })).filter(x => x.j !== q.answer && x.n > 0).sort((a, b) => b.n - a.n)[0];
            return (
              <p className="metric-note" style={{ margin: 0 }}>
                {wrong && wrong.n * 4 >= p.total ? <><b>Common mistake:</b> {wrong.n} of {p.total} chose &ldquo;{q.options[wrong.j]}&rdquo;. Worth going over in class. </> : null}
                {p.sureWrong ? `${p.sureWrong} ${p.sureWrong === 1 ? "student was" : "students were"} sure and got it wrong. ` : ""}
                {p.blank ? `${p.blank} left it blank.` : ""}
              </p>
            );
          })() : null}
        </section>
      ))}
    </div>
  );
}

export default async function QuizPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me) redirect("/login");
  const { id } = await params;
  if (!isValidObjectId(id)) notFound();
  await connectDb();
  const quiz = await Quiz.findOne({ _id: id, institutionId: me.institutionId }).populate("cohortId", "name").lean();
  if (!quiz) notFound();
  const questions = quiz.questions as Question[];
  const total = quizTotal({ questions });
  const back = { href: "/quizzes", label: "Quizzes" };

  if (me.role === "STUDENT") {
    if (quiz.status !== "PUBLISHED" || String(quiz.cohortId?._id) !== String(me.cohortId)) notFound();
    const attempt = await QuizAttempt.findOne({ quizId: quiz._id, studentId: me.id }).lean();
    const closed = !!quiz.closesAt && new Date(quiz.closesAt).getTime() <= new Date().getTime();
    if (attempt?.submittedAt) {
      return (
        <>
          <PageHeader back={back} title={quiz.title} subtitle="Your result" />
          <div className="panel score-card" style={{ marginBottom: 14 }}>
            <strong>{attempt.score} of {attempt.total}</strong>
            <span>{attempt.total ? Math.round((attempt.score / attempt.total) * 100) : 0}% · submitted <LocalTime value={new Date(attempt.submittedAt).toISOString()} /></span>
            {attempt.overtime && <span className="pill amber">time ran out before you submitted, so nothing was counted</span>}
          </div>
          <Answers items={reviewOf({ questions }, attempt.answers ?? [])} />
        </>
      );
    }
    return (
      <>
        <PageHeader back={back} title={quiz.title} subtitle={quiz.instructions || `${questions.length} multiple-choice ${questions.length === 1 ? "question" : "questions"}, ${total} ${total === 1 ? "point" : "points"}`} />
        {closed && !attempt
          ? <div className="panel empty"><h2>This quiz has closed</h2><p>It can no longer be taken. Ask your instructor if you think that is a mistake.</p></div>
          : <QuizRunner quizId={id} questionCount={questions.length} minutes={quiz.timeLimitMinutes} resume={!!attempt} />}
      </>
    );
  }

  const allowed = await staffCohortIds(me);
  if (allowed && !allowed.includes(String(quiz.cohortId?._id))) notFound();
  const [students, attempts] = await Promise.all([
    User.find({ institutionId: me.institutionId, cohortId: quiz.cohortId?._id, role: "STUDENT", status: "ACTIVE" }).select("name").sort({ name: 1 }).lean() as Promise<{ _id: unknown; name: string }[]>,
    QuizAttempt.find({ quizId: quiz._id }).lean() as Promise<{ studentId: unknown; submittedAt?: Date; score?: number; total?: number; answers?: number[]; confidence?: number[]; overtime?: boolean }[]>,
  ]);
  const done = attempts.filter(a => a.submittedAt);
  const byStudent = new Map(attempts.map(a => [String(a.studentId), a]));
  const stats = questions.map((q, i) => (done.length ? Math.round((done.filter(a => a.answers?.[i] === q.answer).length / done.length) * 100) : 0));
  // For each question: how many chose each option, left it blank, or were sure and wrong.
  const picks: Picks[] = questions.map((q, i) => ({
    counts: q.options.map((_, j) => done.filter(a => a.answers?.[i] === j).length),
    blank: done.filter(a => (a.answers?.[i] ?? -1) < 0).length,
    sureWrong: done.filter(a => a.confidence?.[i] === 2 && a.answers?.[i] !== q.answer).length,
    total: done.length,
  }));
  const average = done.length ? Math.round((done.reduce((n, a) => n + (a.total ? (a.score ?? 0) / a.total : 0), 0) / done.length) * 100) : null;

  return (
    <>
      <PageHeader back={back} title={quiz.title} subtitle={`${quiz.cohortId?.name ?? "Cohort"} · ${quiz.status === "PUBLISHED" ? "published" : "draft, not visible to students"} · ${questions.length} ${questions.length === 1 ? "question" : "questions"} · ${quiz.timeLimitMinutes ? `${quiz.timeLimitMinutes} min` : "no time limit"}`} />
      {quiz.status === "PUBLISHED" && (
        <section className="panel" style={{ marginBottom: 16 }}>
          <div className="panel-head"><h2>Results</h2><span className="metric-note">{done.length} of {students.length} taken{average !== null ? ` · average ${average}%` : ""}</span></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Student</th><th>Score</th><th>Percent</th><th>Submitted</th></tr></thead>
              <tbody>
                {students.map(s => {
                  const a = byStudent.get(String(s._id));
                  return (
                    <tr key={String(s._id)}>
                      <td><strong>{s.name}</strong></td>
                      <td>{a?.submittedAt ? `${a.score} of ${a.total}` : a ? "In progress" : "Not taken"}</td>
                      <td>{a?.submittedAt && a.total ? `${Math.round(((a.score ?? 0) / a.total) * 100)}%` : "—"}</td>
                      <td>{a?.submittedAt ? <><LocalTime value={new Date(a.submittedAt).toISOString()} />{a.overtime ? " · ran out of time" : ""}</> : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <h2 className="section-title">Questions and correct answers</h2>
      <Answers items={questions.map(q => ({ text: q.text, options: q.options, answer: q.answer, chosen: -1, points: q.points ?? 1 }))} stats={done.length ? stats : questions.map(() => 0)} picks={picks} />
    </>
  );
}
