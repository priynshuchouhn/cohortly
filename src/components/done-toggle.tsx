"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import toast from "react-hot-toast";

/** A student's own tick on a note, video or practice question. */
export function DoneToggle({ moduleId, item, done, title }: { moduleId: string; item: string; done: boolean; title: string }) {
  const router = useRouter();
  const [on, setOn] = useState(done);
  const [busy, setBusy] = useState(false);

  async function toggle() {
    const next = !on;
    setOn(next);
    setBusy(true);
    try {
      const r = await fetch("/api/learn", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ moduleId, item, done: next }) });
      if (!r.ok) throw new Error();
      router.refresh();
    } catch {
      setOn(!next);
      toast.error("Could not save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" className={`done-toggle${on ? " on" : ""}`} aria-pressed={on} aria-label={`${on ? "Done" : "Mark as done"}: ${title}`} disabled={busy} onClick={toggle}>
      <Check size={14} aria-hidden="true" />{on ? "Done" : "Mark done"}
    </button>
  );
}
