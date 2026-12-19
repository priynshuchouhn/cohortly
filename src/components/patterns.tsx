import { Puzzle } from "lucide-react";
import type { PatternRow } from "@/lib/learn";

/** Progress by pattern tag, weakest first, so it is clear what to practise next. */
export function PatternTable({ rows, own = false }: { rows: PatternRow[]; own?: boolean }) {
  if (!rows.length) return null;
  const weakest = rows.find(r => r.approved < r.assigned);
  return (
    <section className="panel patterns-panel" style={{ marginBottom: 16 }}>
      <div className="panel-head"><h2><span className="head-icon"><Puzzle aria-hidden="true" /></span>Patterns</h2>{weakest && <span className="metric-note">{own ? "Practise next" : "Weakest"}: <b className="pat-name">{weakest.tag}</b></span>}</div>
      <ul className="bar-list">
        {rows.map(r => (
          <li key={r.tag} className={r.approved >= r.assigned ? "full" : r.approved === 0 ? "zero" : undefined}>
            <span className="pat-name">{r.tag}</span>
            <span className="track" role="img" aria-label={`${r.approved} of ${r.assigned} approved`}><i style={{ width: `${(r.approved / r.assigned) * 100}%` }} /></span>
            <b>{r.approved}/{r.assigned}</b>
          </li>
        ))}
      </ul>
      <p className="metric-note" style={{ margin: "10px 0 0" }}>Approved solutions out of the problems set for each pattern.</p>
    </section>
  );
}
