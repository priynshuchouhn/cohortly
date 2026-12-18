"use client";
import { useState } from "react";
import { toast } from "sonner";

/** Turns emailed copies of inbox notifications on or off for the signed-in person. */
export function EmailToggle({ initial, configured }: { initial: boolean; configured: boolean }) {
  const [on, setOn] = useState(initial);
  async function change(next: boolean) {
    setOn(next);
    const r = await fetch("/api/account", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ emailNotifications: next }) }).catch(() => null);
    if (!r?.ok) { setOn(!next); return void toast.error("Could not save that."); }
    toast.success(next ? "Email notifications on" : "Email notifications off");
  }
  return (
    <>
      <label className="check"><input type="checkbox" checked={on} onChange={e => change(e.target.checked)} /> Email me a copy of my notifications</label>
      <p className="metric-note" style={{ margin: "8px 0 0" }}>{configured ? "Feedback, reminders and announcements also arrive by email." : "Email is not set up on this server yet, so nothing is sent. An administrator needs to configure a mail server."}</p>
    </>
  );
}
