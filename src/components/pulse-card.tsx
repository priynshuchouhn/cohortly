"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";

const SCALES = [
  { key: "difficulty", question: "How hard was this week?", low: "Easy", high: "Very hard" },
  { key: "confidence", question: "How confident do you feel about the material?", low: "Lost", high: "Confident" },
] as const;

/** A two-question check-in, asked once a week. */
export function PulseCard() {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const ready = SCALES.every(s => values[s.key]);
  async function send() {
    setBusy(true);
    try {
      const r = await fetch("/api/pulse", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...values, note }) });
      if (!r.ok) return void toast.error("Could not save that. Try again.");
      toast.success("Thanks. Your instructor will see this.");
      router.refresh();
    } finally { setBusy(false); }
  }
  return (
    <section className="panel pulse" aria-label="Weekly check-in">
      <div className="panel-head"><h2>Weekly check-in</h2><span className="metric-note">Two questions, once a week</span></div>
      {SCALES.map(s => (
        <fieldset key={s.key}>
          <legend>{s.question}</legend>
          <div className="scale">
            <span className="metric-note">{s.low}</span>
            <span className="segmented">
              {[1, 2, 3, 4, 5].map(n => <label key={n}><input type="radio" name={s.key} checked={values[s.key] === n} onChange={() => setValues(v => ({ ...v, [s.key]: n }))} aria-label={`${n} of 5`} />{n}</label>)}
            </span>
            <span className="metric-note">{s.high}</span>
          </div>
        </fieldset>
      ))}
      <label className="field">Anything your instructor should know? <input value={note} maxLength={500} onChange={e => setNote(e.target.value)} /></label>
      <button className="button" onClick={send} disabled={!ready || busy}>{busy ? "Saving…" : "Send"}</button>
    </section>
  );
}
