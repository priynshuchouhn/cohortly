"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Clock3 } from "lucide-react";

/** What a student without a cohort sees: a join-code box, or the request they are waiting on. */
export function JoinCohort({ waiting }: { waiting: { cohort: string; asked: string } | null }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [change, setChange] = useState(false);

  async function call(method: "POST" | "DELETE", body?: unknown) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/join", { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) return setError(json.error || "Could not save. Try again.");
      setChange(false);
      router.refresh();
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (waiting && !change) {
    return (
      <div className="join-wait" role="status">
        <Clock3 size={22} aria-hidden="true" />
        <div>
          <strong>Waiting for approval</strong>
          <p>You asked to join <b>{waiting.cohort}</b> on {waiting.asked}. Your instructor needs to approve it; this page opens your dashboard once they do.</p>
        </div>
        {error && <div className="error" role="alert">{error}</div>}
        <div className="actions">
          <button type="button" className="button secondary" disabled={busy} onClick={() => router.refresh()}>Check again</button>
          <button type="button" className="plain-button link" disabled={busy} onClick={() => setChange(true)}>Use a different code</button>
          <button type="button" className="plain-button link" disabled={busy} onClick={() => call("DELETE")}>Cancel request</button>
        </div>
      </div>
    );
  }
  return (
    <form className="form" onSubmit={e => { e.preventDefault(); call("POST", Object.fromEntries(new FormData(e.currentTarget))); }}>
      {error && <div className="error" role="alert">{error}</div>}
      <label className="field"><span>Cohort join code<b className="req" aria-hidden="true">*</b></span><input name="code" minLength={4} maxLength={20} required autoFocus autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="ABCD-2345" style={{ textTransform: "uppercase", letterSpacing: "0.08em" }} /></label>
      <div className="actions">
        <button className="button" disabled={busy}>{busy ? "Sending…" : "Ask to join"}</button>
        {waiting && <button type="button" className="plain-button link" onClick={() => setChange(false)}>Keep my current request</button>}
      </div>
    </form>
  );
}
