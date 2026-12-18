"use client";
import { useState } from "react";
import { Lightbulb } from "lucide-react";
import toast from "react-hot-toast";

/** Hints for one problem, revealed one at a time. Each reveal is recorded so "solved" and "solved with help" differ. */
export function HintLadder({ assignmentId, problemId, total, revealed: initial }: { assignmentId: string; problemId: string; total: number; revealed: string[] }) {
  const [revealed, setRevealed] = useState(initial);
  const [busy, setBusy] = useState(false);
  if (!total) return null;
  async function next() {
    setBusy(true);
    try {
      const r = await fetch(`/api/assignments/${assignmentId}/hints`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ problemId }) });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) return void toast.error(json.error ?? "Could not load the hint.");
      setRevealed(json.revealed);
    } finally { setBusy(false); }
  }
  const left = total - revealed.length;
  return (
    <section className="hints" aria-label="Hints">
      <h3><Lightbulb aria-hidden="true" />Stuck? {revealed.length ? `${revealed.length} of ${total} hints shown` : `${total} ${total === 1 ? "hint" : "hints"} available`}</h3>
      {revealed.length > 0 && <ol>{revealed.map((h, i) => <li key={i}>{h}</li>)}</ol>}
      {left > 0 && <button type="button" className="button secondary" onClick={next} disabled={busy}>{busy ? "Loading…" : revealed.length ? "Show the next hint" : "Show a hint"}</button>}
      <p className="metric-note" style={{ margin: 0 }}>Try for at least 15 minutes first. Your instructor can see how many hints you used; it does not lower your marks.</p>
    </section>
  );
}
