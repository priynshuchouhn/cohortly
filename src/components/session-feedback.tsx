"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Check, Frown, Meh, Smile } from "lucide-react";

const ANSWERS = [
  { rating: 3, label: "Got it", hint: "I could follow all of it", Icon: Smile },
  { rating: 2, label: "Partly", hint: "Some of it went past me", Icon: Meh },
  { rating: 1, label: "Lost", hint: "I could not follow", Icon: Frown },
];

/** One tap to say how a class went. The comment is optional and comes after the tap. */
export function SessionFeedbackCard({ sessionId, title, rating: first = null, note: firstNote = "" }: { sessionId: string; title: string; rating?: number | null; note?: string }) {
  const router = useRouter();
  const [rating, setRating] = useState<number | null>(first);
  const [note, setNote] = useState(firstNote);
  const [saved, setSaved] = useState(firstNote);
  const [busy, setBusy] = useState(false);

  async function save(body: { rating: number; note?: string }) {
    setBusy(true);
    const r = await fetch(`/api/sessions/${sessionId}/feedback`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) { toast.error((await r?.json().catch(() => null))?.error ?? "Could not save that. Try again."); return false; }
    return true;
  }
  async function pick(next: number) {
    const before = rating;
    setRating(next);
    if (!(await save({ rating: next }))) setRating(before);
  }
  async function sendNote() {
    if (rating === null || !(await save({ rating, note: note.trim() }))) return;
    setSaved(note.trim());
    toast.success("Thanks. Your instructor will see this.");
    router.refresh();
  }

  return (
    <section className="panel class-feedback" aria-label={`How was ${title}?`}>
      <div className="panel-head"><h2>How was {title}?</h2><span className="metric-note">{rating === null ? "One tap" : <><Check size={14} aria-hidden="true" /> Saved</>}</span></div>
      <div className="feedback-choices" role="group" aria-label="Your answer">
        {ANSWERS.map(({ rating: value, label, hint, Icon }) => (
          <button key={value} type="button" className={rating === value ? "on" : undefined} aria-pressed={rating === value} disabled={busy} onClick={() => pick(value)}>
            <Icon size={22} aria-hidden="true" /><strong>{label}</strong><span>{hint}</span>
          </button>
        ))}
      </div>
      {rating !== null && (
        <form className="feedback-note" onSubmit={e => { e.preventDefault(); void sendNote(); }}>
          <label className="field">{rating === 3 ? "Anything that worked well?" : "What was unclear?"}<input value={note} maxLength={500} onChange={e => setNote(e.target.value)} placeholder="A sentence is enough" /></label>
          <button className="button secondary" disabled={busy || note.trim() === saved}>{saved && note.trim() === saved ? "Comment sent" : "Send comment"}</button>
        </form>
      )}
      <p className="metric-note" style={{ margin: 0 }}>Your instructor sees the totals and the comments, not who said what.</p>
    </section>
  );
}
