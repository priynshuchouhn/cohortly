"use client";
import { useState } from "react";
import { Mail } from "lucide-react";
import toast from "react-hot-toast";

/** Asked once on the home page: reminders by email are only sent to people who say yes. */
export function ReminderAsk({ email }: { email: string }) {
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false);
  if (gone) return null;
  async function answer(yes: boolean) {
    setBusy(true);
    const r = await fetch("/api/account", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ emailReminders: yes }) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return void toast.error("Could not save that. Try again.");
    setGone(true);
    toast.success(yes ? "You will get reminders by email. Change this any time in Settings." : "No email reminders. You can turn them on in Settings.");
  }
  return (
    <section className="panel reminder-ask" aria-labelledby="reminder-ask-title">
      <Mail aria-hidden="true" />
      <div>
        <h2 id="reminder-ask-title">Want reminders by email?</h2>
        <p>We can email {email} about sessions starting soon, deadlines and cohort announcements. They always show in your inbox here either way.</p>
      </div>
      <div className="reminder-ask-actions">
        <button type="button" className="button" disabled={busy} onClick={() => answer(true)}>Yes, email me</button>
        <button type="button" className="button secondary" disabled={busy} onClick={() => answer(false)}>No thanks</button>
      </div>
    </section>
  );
}
