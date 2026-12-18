"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function RegisterForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = Object.fromEntries(new FormData(e.currentTarget));
      const r = await fetch("/api/auth/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) return setError(json.error || "Could not create your account. Try again.");
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form" onSubmit={submit}>
      {error && <div className="error" role="alert">{error}</div>}
      <label className="field"><span>Full name<b className="req" aria-hidden="true">*</b></span><input name="name" minLength={2} maxLength={80} required autoComplete="name" /></label>
      <label className="field"><span>Email address<b className="req" aria-hidden="true">*</b></span><input name="email" type="email" required autoComplete="email" /></label>
      <label className="field"><span>Password<b className="req" aria-hidden="true">*</b></span><input name="password" type="password" minLength={10} maxLength={128} required autoComplete="new-password" aria-describedby="register-password-hint" /><span className="optional" id="register-password-hint">At least 10 characters</span></label>
      <button className="button" disabled={busy}>{busy ? "Creating…" : "Create account"}</button>
    </form>
  );
}
