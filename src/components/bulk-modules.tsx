"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { ask } from "./confirm";

type Row = { id: string; name: string; order: number; items: number; draft: boolean };
type Result = { what: "publish" | "draft" | "modules" | "contents"; done: number; items: number; skipped: { name: string; reason: string }[] };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const summary = (r: Result) =>
  r.what === "publish" ? `${plural(r.done, "module")} published`
  : r.what === "draft" ? `${plural(r.done, "module")} moved to draft`
  : r.what === "modules" ? `${plural(r.done, "module")} deleted`
  : `${plural(r.items, "item")} removed from ${plural(r.done, "module")}`;

/** Pick modules of a course, then publish them, move them to draft, delete them, or only empty them of their notes, videos and practice questions. */
export function BulkModules({ modules }: { modules: Row[] }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const chosen = modules.filter(m => picked.has(m.id));
  const items = chosen.reduce((sum, m) => sum + m.items, 0);
  const drafts = chosen.filter(m => m.draft).length;
  const live = chosen.length - drafts;
  const all = chosen.length === modules.length && modules.length > 0;

  function toggle(id: string) {
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    setPicked(next);
  }

  async function run(what: Result["what"]) {
    // Publishing and drafting can be undone with the other button, so only the two removals ask first.
    const question = what === "modules" ? `Delete ${plural(chosen.length, "module")} with ${plural(items, "item")} inside? This cannot be undone.`
      : what === "contents" ? `Remove all ${plural(items, "note, video and practice question")} from ${plural(chosen.length, "module")}? The modules stay. This cannot be undone.` : "";
    if (question && !(await ask(question, { danger: true, confirmLabel: what === "modules" ? "Delete modules" : "Empty modules" }))) return;
    setBusy(true);
    try {
      const r = await fetch("/api/modules/bulk", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ what, ids: chosen.map(m => m.id) }) });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) return void toast.error(body.error ?? "That did not work. Try again.");
      setResult(body);
      setPicked(new Set());
      toast.success(summary(body));
      router.refresh();
    } catch {
      toast.error("Could not reach the server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="form">
      <p className="prose" style={{ margin: 0 }}>Choose modules, then publish them, hide them as drafts, empty them or delete them. A module that assignments or sessions are built on is never deleted; it is skipped and listed here.</p>
      {result && (
        <div className="reveal" role="status">
          <strong>{summary(result)}</strong>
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
            <button type="button" className="button" disabled={busy || drafts === 0} onClick={() => run("publish")}>Publish {drafts || ""}</button>
            <button type="button" className="button secondary" disabled={busy || live === 0} onClick={() => run("draft")}>Move {live || ""} to draft</button>
            <button type="button" className="button secondary" disabled={busy || items === 0} onClick={() => run("contents")}>Empty ({plural(items, "item")})</button>
            <button type="button" className="button secondary danger" disabled={busy || chosen.length === 0} onClick={() => run("modules")}>Delete {plural(chosen.length, "module")}</button>
          </div>
        </>
      )}
    </div>
  );
}
