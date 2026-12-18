"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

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
    <div className="panel empty" role="status">
      {state.kind === "working" && <h2>Recording your attendance…</h2>}
      {state.kind === "done" && (
        <>
          <h2>{state.status === "LATE" ? "You are marked late" : "You are marked present"}</h2>
          <p>{state.status === "LATE" ? "You arrived more than 10 minutes after the session started." : "You can put your phone away."}</p>
        </>
      )}
      {state.kind === "error" && (
        <>
          <h2>Not recorded</h2>
          <p>{state.message}</p>
          <p>Codes expire within seconds. Scan the code on the screen again.</p>
        </>
      )}
      <p><Link className="link" href="/dashboard">Go to dashboard</Link></p>
    </div>
  );
}
