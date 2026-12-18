"use client";
import { useState } from "react";
import toast from "react-hot-toast";

async function save(body: Record<string, boolean>) {
  const r = await fetch("/api/account", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  return Boolean(r?.ok);
}

/** The signed-in person's two email choices: copies of personal notifications, and cohort-wide reminders. */
export function EmailToggle({ initial, reminders, configured }: { initial: boolean; reminders: boolean; configured: boolean }) {
  const [on, setOn] = useState(initial);
  const [remind, setRemind] = useState(reminders);
  async function change(next: boolean) {
    setOn(next);
    if (!(await save({ emailNotifications: next }))) { setOn(!next); return void toast.error("Could not save that."); }
    toast.success(next ? "Email notifications on" : "Email notifications off");
  }
  async function changeReminders(next: boolean) {
    setRemind(next);
    if (!(await save({ emailReminders: next }))) { setRemind(!next); return void toast.error("Could not save that."); }
    toast.success(next ? "Email reminders on" : "Email reminders off");
  }
  if (!configured) return <p className="metric-note" style={{ margin: 0 }}>Email is not set up on this server yet, so nothing is sent. An administrator needs to configure a mail server.</p>;
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div>
        <label className="check"><input type="checkbox" checked={on} onChange={e => change(e.target.checked)} /> Email me messages meant for me</label>
        <p className="metric-note" style={{ margin: "6px 0 0" }}>Feedback on your solutions, replies to your questions and decisions on your requests.</p>
      </div>
      <div>
        <label className="check"><input type="checkbox" checked={on && remind} disabled={!on} onChange={e => changeReminders(e.target.checked)} /> Email me reminders and announcements</label>
        <p className="metric-note" style={{ margin: "6px 0 0" }}>{on ? "Sessions starting soon, deadlines, new assignments and announcements for your cohort. They always appear in your inbox here either way." : "Turn on email above to choose this."}</p>
      </div>
    </div>
  );
}
