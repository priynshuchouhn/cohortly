import { notFound, redirect } from "next/navigation";
import { isValidObjectId } from "mongoose";
import Link from "next/link";
import { BarChart3, ChevronLeft, CircleHelp, ClipboardCheck, Lightbulb, Timer, Trophy, Users } from "lucide-react";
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

type HeroProps = { title: string; status: string; muted?: boolean; chips: React.ReactNode; side?: { percent: number; title: string; note: string } };

function Hero({ title, status, muted, chips, side }: HeroProps) {
  return (
    <header className={`module-hero${muted ? " cancelled" : ""}`}>
      <div className="dash-glow" aria-hidden="true" />
      <div className="module-hero-main">
        <Link className="back-link" href="/quizzes"><ChevronLeft aria-hidden="true" />Quizzes</Link>
        <div className="module-hero-title">
          <span className="module-num" aria-hidden="true"><ClipboardCheck /></span>
          <div><span className="session-status">{status}</span><h1>{title}</h1></div>
        </div>
        <ul className="dash-chips">{chips}</ul>
      </div>
      {side && (
        <div className="module-hero-side" role="status">
          <div className="ring" style={{ "--p": side.percent } as React.CSSProperties} aria-hidden="true"><span>{side.percent}%</span></div>
          <div><strong>{side.title}</strong><span>{side.note}</span></div>
        </div>
      )}
    </header>
  );
}

function Answers({ items, stats, picks }: { items: Review[]; stats?: number[]; picks?: Picks[] }) {
  return (
    <div className="quiz">
      {items.map((q, i) => (
        <section className="panel quiz-question" key={i}>
          <h2 className="question-head"><span className="head-icon attempt-num" aria-hidden="true">{i + 1}</span><span>Question {i + 1}</span><span className="optional">{q.points} {q.points === 1 ? "point" : "points"}</span>{stats && picks?.[i]?.total ? <b className={`pill ${stats[i] >= 70 ? "" : stats[i] >= 40 ? "amber" : "red"}`}>{stats[i]}% got this right</b> : !stats ? <b className={`pill ${q.chosen === q.answer ? "" : q.chosen < 0 ? "grey" : "red"}`}>{q.chosen === q.answer ? "Correct" : q.chosen < 0 ? "Not answered" : "Incorrect"}</b> : null}</h2>
          <p className="prose">{q.text}</p>
          {q.options.map((option, j) => {
            const right = j === q.answer;
            const wrong = !stats && j === q.chosen && !right;
            return (
              <div className={`choice static${right ? " right" : wrong ? " wrong" : ""}`} key={j} style={picks?.[i]?.total ? { "--pct": `${Math.round(((picks[i].counts[j] ?? 0) / picks[i].total) * 100)}%` } as React.CSSProperties : undefined}>
                <span className="letter" aria-hidden="true">{String.fromCharCode(65 + j)}</span>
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
              <p className="metric-note quiz-insight">
                {wrong && wrong.n * 4 >= p.total || p.sureWrong || p.blank ? <Lightbulb aria-hidden="true" /> : null}
                <span>
                {wrong && wrong.n * 4 >= p.total ? <><b>Common mistake:</b> {wrong.n} of {p.total} chose &ldquo;{q.options[wrong.j]}&rdquo;. Worth going over in class. </> : null}
                {p.sureWrong ? `${p.sureWrong} ${p.sureWrong === 1 ? "student was" : "students were"} sure and got it wrong. ` : ""}
                {p.blank ? `${p.blank} left it blank.` : ""}
                </span>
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
  const countChips = <>
    <li><CircleHelp aria-hidden="true" />{questions.length} {questions.length === 1 ? "question" : "questions"}</li>
    <li><Trophy aria-hidden="true" />{total} {total === 1 ? "point" : "points"}</li>
    <li><Timer aria-hidden="true" />{quiz.timeLimitMinutes ? `${quiz.timeLimitMinutes} min` : "No time limit"}</li>
  </>;

  if (me.role === "STUDENT") {
    if (quiz.status !== "PUBLISHED" || String(quiz.cohortId?._id) !== String(me.cohortId)) notFound();
    const attempt = await QuizAttempt.findOne({ quizId: quiz._id, studentId: me.id }).lean();
    const closed = !!quiz.closesAt && new Date(quiz.closesAt).getTime() <= new Date().getTime();
    if (attempt?.submittedAt) {
      return (
        <div className="module-page quiz-page">
          <Hero title={quiz.title} status="Your result" chips={<>{countChips}<li>Submitted <LocalTime value={new Date(attempt.submittedAt).toISOString()} /></li></>}
            side={{ percent: attempt.total ? Math.round((attempt.score / attempt.total) * 100) : 0, title: `${attempt.score} of ${attempt.total}`, note: attempt.overtime ? "Time ran out before you submitted, so nothing was counted" : "Your score. Each question is marked below." }} />
          <Answers items={reviewOf({ questions }, attempt.answers ?? [])} />
        </div>
      );
    }
    return (
      <div className="module-page quiz-page">
        <Hero title={quiz.title} status={closed && !attempt ? "Closed" : attempt ? "In progress" : "Ready to take"} muted={closed && !attempt} chips={<>{countChips}{quiz.closesAt && <li>{closed ? "Closed" : "Closes"} <LocalTime value={new Date(quiz.closesAt).toISOString()} /></li>}</>} />
        {quiz.instructions && <p className="panel prose quiz-intro">{quiz.instructions}</p>}
        {closed && !attempt
          ? <div className="panel empty"><h2>This quiz has closed</h2><p>It can no longer be taken. Ask your instructor if you think that is a mistake.</p></div>
          : <QuizRunner quizId={id} questionCount={questions.length} minutes={quiz.timeLimitMinutes} resume={!!attempt} />}
      </div>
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
    <div className="module-page quiz-page">
      <Hero title={quiz.title} status={quiz.status === "PUBLISHED" ? "Published" : "Draft, not visible to students"} muted={quiz.status !== "PUBLISHED"}
        chips={<><li><Users aria-hidden="true" />{quiz.cohortId?.name ?? "Cohort"}</li>{countChips}</>}
        side={average !== null ? { percent: average, title: `${done.length} of ${students.length} taken`, note: "Average score so far" } : undefined} />
      {quiz.status === "PUBLISHED" && (
        <section className="panel" style={{ marginBottom: 16 }}>
          <div className="panel-head"><h2><span className="head-icon"><BarChart3 aria-hidden="true" /></span>Results</h2><span className="metric-note">{done.length} of {students.length} taken{average !== null ? ` · average ${average}%` : ""}</span></div>
          <div className="table-wrap sub-table">
            <table>
              <thead><tr><th>Student</th><th>Score</th><th>Percent</th><th>Submitted</th></tr></thead>
              <tbody>
                {students.map(s => {
                  const a = byStudent.get(String(s._id));
                  return (
                    <tr key={String(s._id)}>
                      <td><span className="who"><span className="avatar" aria-hidden="true">{s.name.trim().charAt(0).toUpperCase()}</span>{s.name}</span></td>
                      <td>{a?.submittedAt ? `${a.score} of ${a.total}` : a ? <span className="pill amber">In progress</span> : <span className="pill grey">Not taken</span>}</td>
                      <td>{a?.submittedAt && a.total ? <span className="marks"><span className="track" aria-hidden="true"><span style={{ width: `${Math.round(((a.score ?? 0) / a.total) * 100)}%` }} /></span><b>{Math.round(((a.score ?? 0) / a.total) * 100)}</b>%</span> : <span className="muted">—</span>}</td>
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
    </div>
  );
}
