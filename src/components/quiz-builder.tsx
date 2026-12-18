"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";

type Q = { key: number; text: string; options: string[]; answer: number; points: number };

/** Multiple-choice questions, carried to the form as one JSON value. Pick the radio next to the correct option. */
export function QuizBuilder({ name }: { name: string }) {
  const blank = (key: number): Q => ({ key, text: "", options: ["", "", "", ""], answer: 0, points: 1 });
  const [rows, setRows] = useState<Q[]>([blank(0)]);
  const [next, setNext] = useState(1);
  const update = (key: number, patch: Partial<Q>) => setRows(all => all.map(r => (r.key === key ? { ...r, ...patch } : r)));

  // Blank options are dropped, so the correct answer's position is recalculated against what is left.
  const filled = rows.filter(r => r.text.trim()).map(r => {
    const kept = r.options.map((text, i) => ({ text: text.trim(), i })).filter(o => o.text);
    return { text: r.text, options: kept.map(o => o.text), answer: Math.max(0, kept.findIndex(o => o.i === r.answer)), points: r.points };
  });

  return (
    <fieldset className="rows quiz-builder">
      <legend>Questions</legend>
      <input type="hidden" name={name} data-json="" value={JSON.stringify(filled)} readOnly />
      {rows.map((row, n) => (
        <div className="question" key={row.key}>
          <div className="question-head">
            <b>Question {n + 1}</b>
            <label>Points <input aria-label={`Points for question ${n + 1}`} type="number" min={1} max={100} value={row.points} onChange={e => update(row.key, { points: Math.max(1, Number(e.target.value) || 1) })} /></label>
            <button type="button" className="plain-button" aria-label={`Remove question ${n + 1}`} disabled={rows.length <= 1} onClick={() => setRows(all => all.filter(r => r.key !== row.key))}><Trash2 size={16} /></button>
          </div>
          <input aria-label={`Question ${n + 1}`} placeholder="What is the time complexity of binary search?" value={row.text} onChange={e => update(row.key, { text: e.target.value })} />
          {row.options.map((option, i) => (
            <label className="option" key={i}>
              <input type="radio" name={`correct-${row.key}`} checked={row.answer === i} onChange={() => update(row.key, { answer: i })} aria-label={`Option ${i + 1} is correct`} />
              <input aria-label={`Option ${i + 1}`} placeholder={i < 2 ? `Option ${i + 1}` : `Option ${i + 1} (optional)`} value={option} onChange={e => update(row.key, { options: row.options.map((o, j) => (j === i ? e.target.value : o)) })} />
            </label>
          ))}
        </div>
      ))}
      <button type="button" className="plain-button row-link" onClick={() => { setRows(all => [...all, blank(next)]); setNext(n => n + 1); }}><Plus size={14} /> Add question</button>
      <p className="metric-note">Select the circle beside the correct option. Students never see which one it is until they have submitted.</p>
    </fieldset>
  );
}
