"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";

type Row = { key: number; title: string; url: string; difficulty: "EASY" | "MEDIUM" | "HARD"; kind: "CODE" | "LINK" | "TEXT"; tags: string; hints: string };

/** Editable problem rows, carried to the form as one JSON value. */
export function ProblemsInput({ name, minimum = 1 }: { name: string; minimum?: number }) {
  const blank = (key: number): Row => ({ key, title: "", url: "", difficulty: "EASY", kind: "CODE", tags: "", hints: "" });
  const [rows, setRows] = useState<Row[]>(minimum ? [blank(0)] : []);
  const [next, setNext] = useState(1);
  const update = (key: number, patch: Partial<Row>) => setRows(all => all.map(r => (r.key === key ? { ...r, ...patch } : r)));
  const filled = rows.filter(r => r.title.trim()).map(r => ({ title: r.title, url: r.url, difficulty: r.difficulty, kind: r.kind, tags: r.tags.split(",").map(t => t.trim()).filter(Boolean).slice(0, 5), hints: r.hints.split("\n").map(h => h.trim()).filter(Boolean).slice(0, 3) }));

  return (
    <fieldset className="rows">
      <legend>Problems</legend>
      {/* Empty when nothing is filled in, so the server reports "add at least one problem". */}
      <input type="hidden" name={name} data-json="" value={filled.length || minimum ? JSON.stringify(filled) : ""} readOnly />
      {rows.map(row => (
        <div className="row" key={row.key}>
          <input aria-label="Problem title" placeholder="Title" value={row.title} onChange={e => update(row.key, { title: e.target.value })} />
          <input aria-label="Problem link" placeholder="Link to the problem or brief" type="url" value={row.url} onChange={e => update(row.key, { url: e.target.value })} />
          <select aria-label="Difficulty" value={row.difficulty} onChange={e => update(row.key, { difficulty: e.target.value as Row["difficulty"] })}>
            <option value="EASY">Easy</option><option value="MEDIUM">Medium</option><option value="HARD">Hard</option>
          </select>
          <select aria-label="What students hand in" value={row.kind} onChange={e => update(row.key, { kind: e.target.value as Row["kind"] })}>
            <option value="CODE">Code</option><option value="LINK">Project link</option><option value="TEXT">Written answer</option>
          </select>
          <button type="button" className="plain-button" aria-label="Remove problem" disabled={rows.length <= minimum} onClick={() => setRows(all => all.filter(r => r.key !== row.key))}><Trash2 size={16} /></button>
          <details className="more">
            <summary>Pattern tags and hints </summary>
            <input aria-label="Pattern tags" placeholder="Tags, separated by commas: two pointers, hashing" value={row.tags} onChange={e => update(row.key, { tags: e.target.value })} />
            <textarea aria-label="Hints" rows={3} placeholder={"Up to three hints, one per line, gentlest first.\nStudents reveal them one at a time."} value={row.hints} onChange={e => update(row.key, { hints: e.target.value })} />
          </details>
        </div>
      ))}
      <button type="button" className="plain-button row-link" onClick={() => { setRows(all => [...all, blank(next)]); setNext(n => n + 1); }}><Plus size={14} /> Add problem</button>
      <p className="metric-note">Choose what students hand in for each one: code, a link to a project (a repository or live site), or a written answer. Points follow your institution&apos;s defaults for each difficulty.</p>
    </fieldset>
  );
}
