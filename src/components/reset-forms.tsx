"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

async function post(url: string, body: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = await r.json().catch(() => ({}));
  return { ok: r.ok, error: (json.fields && Object.values(json.fields).flat()[0]) || json.error };
}

export function ForgotForm() {
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState("busy");
    setError("");
    const result = await post("/api/auth/forgot", { email: new FormData(e.currentTarget).get("email") }).catch(() => ({ ok: false, error: "Could not reach the server." }));
    if (!result.ok) { setError(String(result.error || "Something went wrong. Try again.")); return setState("idle"); }
    setState("sent");
  }
  if (state === "sent") return <div className="all-clear" role="status" style={{ margin: 0 }}>If that address has an account, a reset link is on its way. It expires in one hour.</div>;
  return (
    <form className="form" onSubmit={submit}>
      {error && <div className="error" role="alert">{error}</div>}
      <label className="field"><span>Email address<b className="req" aria-hidden="true">*</b></span><input name="email" type="email" autoComplete="username" required /></label>
      <button className="button" disabled={state === "busy"}>{state === "busy" ? "Sending…" : "Email me a reset link"}</button>
    </form>
  );
}

export function ResetForm({ token, welcome }: { token: string; welcome: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    if (data.password !== data.confirm) return setError("The passwords do not match.");
    setBusy(true);
    setError("");
    const result = await post("/api/auth/reset", { token, password: data.password }).catch(() => ({ ok: false, error: "Could not reach the server." }));
    if (!result.ok) { setError(String(result.error || "Could not set the password.")); return setBusy(false); }
    router.push("/dashboard");
    router.refresh();
  }
  return (
    <form className="form" onSubmit={submit}>
      {error && <div className="error" role="alert">{error}</div>}
      <label className="field"><span>New password<b className="req" aria-hidden="true">*</b></span><span className="optional">at least 10 characters</span><input name="password" type="password" autoComplete="new-password" minLength={10} required /></label>
      <label className="field"><span>Confirm password<b className="req" aria-hidden="true">*</b></span><input name="confirm" type="password" autoComplete="new-password" minLength={10} required /></label>
      <button className="button" disabled={busy}>{busy ? "Saving…" : welcome ? "Set password and sign in" : "Change password and sign in"}</button>
    </form>
  );
}
