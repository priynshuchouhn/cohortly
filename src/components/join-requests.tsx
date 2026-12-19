"use client";
import { useState } from "react";
import { ask } from "./confirm";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";

type Request = { id: string; name: string; email: string; cohort: string; asked: string };

/** Students who entered a join code and are waiting to be let in. Tick some, or approve everyone at once. */
export function JoinRequests({ requests }: { requests: Request[] }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const chosen = requests.filter(r => picked.has(r.id)).map(r => r.id);
  const all = chosen.length === requests.length;

  function toggle(id: string) {
    setPicked(prev => { const next = new Set(prev); if (!next.delete(id)) next.add(id); return next; });
  }

  async function decide(ids: string[], action: "APPROVE" | "DECLINE") {
    if (action === "DECLINE" && !(await ask(`Decline ${ids.length === 1 ? "this request" : `these ${ids.length} requests`}? The student will have to ask again.`, { danger: true, confirmLabel: "Decline" }))) return;
    setBusy(true);
    try {
      const r = await fetch("/api/join-requests", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids, action }) });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(json.error || "Could not save");
      toast.success(`${json.done} ${json.done === 1 ? "request" : "requests"} ${action === "APPROVE" ? "approved" : "declined"}`);
      setPicked(new Set());
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel" aria-labelledby="join-requests-title">
      <div className="panel-head">
        <h2 id="join-requests-title">Join requests <span className="pill">{requests.length}</span></h2>
        <div className="actions">
          {chosen.length > 0 && !all && <>
            <button type="button" className="button secondary small" disabled={busy} onClick={() => decide(chosen, "DECLINE")}>Decline {chosen.length}</button>
            <button type="button" className="button small" disabled={busy} onClick={() => decide(chosen, "APPROVE")}>Approve {chosen.length} selected</button>
          </>}
          {(chosen.length === 0 || all) && <button type="button" className="button small" disabled={busy} onClick={() => decide(requests.map(r => r.id), "APPROVE")}>Approve all {requests.length}</button>}
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr>
            <th style={{ width: 36 }}><input type="checkbox" aria-label="Select all requests" checked={all} onChange={() => setPicked(all ? new Set() : new Set(requests.map(r => r.id)))} /></th>
            <th>Student</th><th>Cohort</th><th>Asked</th><th />
          </tr></thead>
          <tbody>
            {requests.map(r => (
              <tr key={r.id}>
                <td><input type="checkbox" aria-label={`Select ${r.name}`} checked={picked.has(r.id)} onChange={() => toggle(r.id)} /></td>
                <td><strong>{r.name}</strong><br /><span className="muted">{r.email}</span></td>
                <td>{r.cohort}</td>
                <td>{r.asked}</td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                  <button type="button" className="plain-button link" disabled={busy} onClick={() => decide([r.id], "DECLINE")}>Decline</button>{" "}
                  <button type="button" className="button secondary small" disabled={busy} onClick={() => decide([r.id], "APPROVE")}>Approve</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
