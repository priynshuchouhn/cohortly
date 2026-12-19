"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { ask } from "./confirm";

type Row = { id: string; name: string; order: number; items: number; draft: boolean };
type Result = { what: "modules" | "contents"; done: number; items: number; skipped: { name: string; reason: string }[] };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Pick modules of a course, then delete them or only empty them of their notes, videos and practice questions. */
export function BulkRemove({ modules }: { modules: Row[] }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const chosen = modules.filter(m => picked.has(m.id));
  const items = chosen.reduce((sum, m) => sum + m.items, 0);
  const all = chosen.length === modules.length && modules.length > 0;

  function toggle(id: string) {
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    setPicked(next);
  }

  async function run(what: Result["what"]) {
    const question = what === "modules"
      ? `Delete ${plural(chosen.length, "module")} with ${plural(items, "item")} inside? This cannot be undone.`
      : `Remove all ${plural(items, "note, video and practice question")} from ${plural(chosen.length, "module")}? The modules stay. This cannot be undone.`;
    if (!(await ask(question, { danger: true, confirmLabel: what === "modules" ? "Delete modules" : "Empty modules" }))) return;
    setBusy(true);
    try {
      const r = await fetch("/api/modules/bulk", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ what, ids: chosen.map(m => m.id) }) });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) return void toast.error(body.error ?? "That did not work. Try again.");
      setResult(body);
      setPicked(new Set());
      toast.success(what === "modules" ? `${plural(body.done, "module")} deleted` : `${plural(body.items, "item")} removed`);
      router.refresh();
    } catch {
      toast.error("Could not reach the server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="form">
      <p className="prose" style={{ margin: 0 }}>Choose modules, then delete them outright or only empty them. A module that assignments or sessions are built on is never deleted; it is skipped and listed here.</p>
      {result && (
        <div className="reveal" role="status">
          <strong>{result.what === "modules" ? `${plural(result.done, "module")} deleted` : `${plural(result.items, "item")} removed from ${plural(result.done, "module")}`}</strong>
          {result.skipped.length > 0 && <p>{result.skipped.length} skipped: {result.skipped.map(s => `${s.name} (${s.reason})`).join("; ")}</p>}
        </div>
      )}
      {modules.length === 0 ? <p className="empty">This course has no modules.</p> : (
        <>
          <label className="pick-row"><input type="checkbox" checked={all} onChange={() => setPicked(all ? new Set() : new Set(modules.map(m => m.id)))} /> <strong>Select all {modules.length}</strong></label>
          <div className="pick-list">
            {modules.map(m => (
              <label className="pick-row" key={m.id}>
                <input type="checkbox" checked={picked.has(m.id)} onChange={() => toggle(m.id)} />
                <span>{m.order}. {m.name}{m.draft && <span className="pill grey" style={{ marginLeft: 6 }}>draft</span>}</span>
                <span className="metric-note">{plural(m.items, "item")}</span>
              </label>
            ))}
          </div>
          <div className="actions">
            <button type="button" className="button secondary danger" disabled={busy || chosen.length === 0} onClick={() => run("modules")}>Delete {plural(chosen.length, "module")}</button>
            <button type="button" className="button secondary" disabled={busy || items === 0} onClick={() => run("contents")}>Empty them ({plural(items, "item")})</button>
          </div>
        </>
      )}
    </div>
  );
}
