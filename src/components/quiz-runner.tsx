"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ask } from "./confirm";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Clock } from "lucide-react";

type Question = { id: string; text: string; options: string[]; points: number };
type Paper = { questions: Question[]; deadline: string | null };

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** Runs one attempt: fetches the questions when the student starts, counts down, and hands the answers in. */
export function QuizRunner({ quizId, questionCount, minutes, resume }: { quizId: string; questionCount: number; minutes?: number; resume?: boolean }) {
  const router = useRouter();
  const [paper, setPaper] = useState<Paper | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  const [left, setLeft] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const sent = useRef(false);
  const [sure, setSure] = useState<number[]>([]);
  const latest = useRef<number[]>([]);
  const latestSure = useRef<number[]>([]);
  useEffect(() => { latest.current = answers; latestSure.current = sure; }, [answers, sure]);

  async function start() {
    setBusy(true);
    try {
      const r = await fetch(`/api/quizzes/${quizId}/start`, { method: "POST" });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(json.error ?? "Could not start the quiz"); router.refresh(); return; }
      setPaper(json);
      setAnswers(json.questions.map(() => -1));
      setSure(json.questions.map(() => -1));
    } finally { setBusy(false); }
  }

  const submit = useCallback(async () => {
    if (sent.current) return;
    sent.current = true;
    setBusy(true);
    try {
      const r = await fetch(`/api/quizzes/${quizId}/submit`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answers: latest.current, confidence: latestSure.current }) });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) { sent.current = false; toast.error(json.error ?? "Could not submit. Try again."); return; }
      toast.success(`Submitted: ${json.score} of ${json.total}`);
      router.refresh();
    } catch { sent.current = false; toast.error("Could not submit. Check your connection and try again."); }
    finally { setBusy(false); }
  }, [quizId, router]);

  // The countdown follows the server's deadline, so reloading the page does not give extra time.
  useEffect(() => {
    if (!paper?.deadline) return;
    const end = new Date(paper.deadline).getTime();
    const tick = () => {
      const seconds = Math.max(0, Math.round((end - Date.now()) / 1000));
      setLeft(seconds);
      if (seconds === 0) submit();
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [paper, submit]);

  if (!paper) {
    return (
      <div className="panel quiz-start">
        <p>{questionCount} {questionCount === 1 ? "question" : "questions"}{minutes ? ` · ${minutes} minutes once you start` : " · no time limit"} · one attempt</p>
        {minutes ? <p className="metric-note">The clock keeps running if you close the page. Answers are handed in automatically when time runs out.</p> : null}
        <button className="button" onClick={start} disabled={busy}>{busy ? "Starting…" : resume ? "Continue quiz" : "Start quiz"}</button>
      </div>
    );
  }

  const done = answers.filter(a => a >= 0).length;
  return (
    <form className="quiz" onSubmit={async e => { e.preventDefault(); if (done < paper.questions.length && !(await ask(`You have answered ${done} of ${paper.questions.length}. Submit anyway?`, { title: "Some questions are unanswered", confirmLabel: "Submit anyway" }))) return; submit(); }}>
      <div className={`quiz-bar${left !== null && left <= 60 ? " low" : ""}`} role="status">
        <span>{done} of {paper.questions.length} answered</span>
        <span className="track" aria-hidden="true"><span style={{ width: `${(done / paper.questions.length) * 100}%` }} /></span>
        {left !== null && <span className="timer"><Clock aria-hidden="true" /> <span aria-label="Time left">{clock(left)}</span></span>}
      </div>
      {paper.questions.map((q, i) => (
        <fieldset className="panel quiz-question" key={q.id}>
          <legend className="question-head"><span className="head-icon attempt-num" aria-hidden="true">{i + 1}</span>Question {i + 1} <span className="optional">{q.points} {q.points === 1 ? "point" : "points"}</span></legend>
          <p className="prose">{q.text}</p>
          {q.options.map((option, j) => (
            <label className={`choice${answers[i] === j ? " picked" : ""}`} key={j}>
              <input type="radio" name={`q-${q.id}`} checked={answers[i] === j} onChange={() => setAnswers(all => all.map((a, k) => (k === i ? j : a)))} />
              <span>{option}</span>
            </label>
          ))}
          <div className="sure-row">
            <span id={`sure-${q.id}`}>How sure are you?</span>
            <span className="segmented" role="radiogroup" aria-labelledby={`sure-${q.id}`}>
              {["Guessing", "Not sure", "Sure"].map((label, k) => (
                <label key={label}><input type="radio" name={`sure-${q.id}`} checked={sure[i] === k} onChange={() => setSure(all => all.map((a, n) => (n === i ? k : a)))} />{label}</label>
              ))}
            </span>
          </div>
        </fieldset>
      ))}
      <button className="button" disabled={busy}>{busy ? "Submitting…" : "Submit answers"}</button>
    </form>
  );
}
