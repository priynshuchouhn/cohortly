"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { CircleCheck, CircleX, Clock, LayoutDashboard, LoaderCircle } from "lucide-react";

type State = { kind: "working" } | { kind: "done"; status: string } | { kind: "error"; message: string };

/** Marks the signed-in student present using the token carried by the scanned QR code. */
export function MarkAttendance({ token }: { token: string }) {
  const [state, setState] = useState<State>({ kind: "working" });

  useEffect(() => {
    let cancelled = false;
    fetch("/api/attendance/mark", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) })
      .then(async r => ({ ok: r.ok, json: await r.json().catch(() => ({})) }))
      .then(({ ok, json }) => {
        if (cancelled) return;
        setState(ok ? { kind: "done", status: json.status } : { kind: "error", message: json.error || "Attendance could not be recorded." });
      })
      .catch(() => { if (!cancelled) setState({ kind: "error", message: "Could not reach the server. Scan the code again." }); });
    return () => { cancelled = true; };
  }, [token]);

  return (
    <div className={`panel checkin-result ${state.kind === "working" ? "working" : state.kind === "error" ? "failed" : state.status === "LATE" ? "late" : "present"}`} role="status">
      <span className="checkin-badge" aria-hidden="true">{state.kind === "working" ? <LoaderCircle /> : state.kind === "error" ? <CircleX /> : state.status === "LATE" ? <Clock /> : <CircleCheck />}</span>
      {state.kind === "working" && <h2>Recording your attendance…</h2>}
      {state.kind === "done" && (
        <>
          <h2>{state.status === "LATE" ? "You are marked late" : "You are marked present"}</h2>
          <p>{state.status === "LATE" ? "You arrived after the cut-off for being on time." : "You can put your phone away."}</p>
        </>
      )}
      {state.kind === "error" && (
        <>
          <h2>Not recorded</h2>
          <p>{state.message}</p>
          <p>Codes expire within seconds. Scan the code on the screen again.</p>
        </>
      )}
      {state.kind !== "working" && <Link className="button secondary" href="/dashboard"><LayoutDashboard aria-hidden="true" />Go to dashboard</Link>}
    </div>
  );
}
