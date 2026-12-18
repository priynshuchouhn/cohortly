"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Check } from "lucide-react";

/** The round tick beside a problem on a sheet. Saves at once and can be undone. */
export function SheetTick({ sheetId, problemId, done, title }: { sheetId: string; problemId: string; done: boolean; title: string }) {
  const router = useRouter();
  const [on, setOn] = useState(done);
  const [busy, setBusy] = useState(false);
  async function toggle() {
    const next = !on;
    setOn(next);
    setBusy(true);
    const r = await fetch(`/api/sheets/${sheetId}/done`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ problemId, done: next }) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) { setOn(!next); return void toast.error("Could not save. Try again."); }
    router.refresh();
  }
  return (
    <button type="button" className={`sheet-tick${on ? " on" : ""}`} role="checkbox" aria-checked={on} aria-label={`Solved: ${title}`} disabled={busy} onClick={toggle}>
      <Check size={16} aria-hidden="true" />
    </button>
  );
}
