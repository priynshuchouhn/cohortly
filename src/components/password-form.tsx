"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function PasswordForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    if (data.newPassword !== data.confirmPassword) return setError("The new passwords do not match.");
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/auth/password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ currentPassword: data.currentPassword, newPassword: data.newPassword }),
      });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) return setError(json.fields?.newPassword?.[0] || json.error || "Could not change the password.");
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
      <label className="field"><span>Current password<b className="req" aria-hidden="true">*</b></span><input name="currentPassword" type="password" autoComplete="current-password" required /></label>
      <label className="field"><span>New password<b className="req" aria-hidden="true">*</b></span><input name="newPassword" type="password" autoComplete="new-password" minLength={10} required /></label>
      <label className="field"><span>Confirm new password<b className="req" aria-hidden="true">*</b></span><input name="confirmPassword" type="password" autoComplete="new-password" minLength={10} required /></label>
      <button className="button" disabled={busy}>{busy ? "Saving…" : "Change password"}</button>
    </form>
  );
}
