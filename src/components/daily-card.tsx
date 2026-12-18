"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { CircleCheck, ExternalLink, Sparkles } from "lucide-react";
import { confetti } from "./celebrate";

type Daily = { title: string; url?: string; difficulty: string; solvedBy: number; cohortSize: number; solved: boolean; onLeetcode: boolean; hoursLeft: number };

/** Today's practice problem for the cohort, with how many classmates have solved it. */
export function DailyCard({ daily, canSolve }: { daily: Daily; canSolve: boolean }) {
  const router = useRouter();
  const [state, setState] = useState(daily);
  const [busy, setBusy] = useState(false);
  const share = state.cohortSize ? Math.min(100, Math.round((state.solvedBy / state.cohortSize) * 100)) : 0;

  async function solve() {
    setBusy(true);
    try {
      const res = await fetch("/api/daily", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not save that");
      setState(current => ({ ...current, solved: true, solvedBy: data.solvedBy }));
      confetti();
      toast.success(`Daily problem solved. +${data.xp} XP`);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save that");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`panel daily${state.solved ? " done" : ""}`} aria-label="Daily problem">
      <div className="panel-head">
        <h2><Sparkles aria-hidden="true" />Daily problem</h2>
        <span className="metric-note">{state.solved ? "Done for today" : `${state.hoursLeft} ${state.hoursLeft === 1 ? "hour" : "hours"} left`}</span>
      </div>
      <p className="daily-title">
        {state.url ? <a className="row-link" href={state.url} target="_blank" rel="noreferrer">{state.title}<ExternalLink aria-hidden="true" /></a> : <strong>{state.title}</strong>}
        <span className={`pill ${state.difficulty === "EASY" ? "" : state.difficulty === "MEDIUM" ? "amber" : "red"}`}>{state.difficulty.toLowerCase()}</span>
      </p>
      <div className="progress-row">
        <div className="progress-meta"><span>Solved by {state.solvedBy} of {state.cohortSize} classmates</span></div>
        <div className="track"><span style={{ width: `${share}%` }} /></div>
      </div>
      {canSolve && (
        state.solved ? (
          <p className="daily-done"><CircleCheck aria-hidden="true" />Solved. Come back tomorrow for a new one.</p>
        ) : (
          <div className="daily-actions">
            <button type="button" className="button" disabled={busy} onClick={solve}>{busy ? "Saving…" : "I solved it"}</button>
            <span className="metric-note">{state.onLeetcode ? "Your LeetCode profile shows this one as accepted." : "Solve it first, then mark it. Worth 5 XP and it keeps your streak alive."}</span>
          </div>
        )
      )}
    </section>
  );
}
