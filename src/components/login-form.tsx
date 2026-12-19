"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { PasswordField } from "./password-field";

export function LoginForm({ demo }: { demo: boolean }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = Object.fromEntries(new FormData(e.currentTarget));
      const r = await fetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) return setError(json.error || "Sign-in failed. Try again.");
      // One navigation only: following it with a refresh rendered the home page twice.
      router.replace(json.mustChangePassword ? "/change-password" : "/dashboard");
      return;
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form" onSubmit={submit}>
      {error && <div className="error" role="alert">{error}</div>}
      <label className="field"><span>Email address<b className="req" aria-hidden="true">*</b></span><input name="email" type="email" autoComplete="username" defaultValue={demo ? "admin@cohortly.dev" : ""} required /></label>
      <PasswordField label="Password" name="password" autoComplete="current-password" defaultValue={demo ? "Cohortly@123" : ""} minLength={8} required />
      <button className="button" disabled={busy}>{busy ? "Signing in…" : <>Sign in<ArrowRight aria-hidden="true" /></>}</button>
      <a className="link" href="/forgot-password" style={{ justifySelf: "start", fontSize: 14 }}>Forgot your password?</a>
    </form>
  );
}
