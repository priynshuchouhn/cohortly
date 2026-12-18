"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";

type Key = "messagesOff" | "officeHoursOff";
const WORDS: Record<Key, { label: string; on: string; off: string }> = {
  messagesOff: { label: "Private messages", on: "Students can write privately to their instructors.", off: "Off. Students do not see Messages, and nobody can write to them there." },
  officeHoursOff: { label: "Office hours", on: "Students can book one-to-one slots with their instructors.", off: "Off. Students cannot book slots. Bookings already made stay." },
};

/** Two switches on a cohort's page. Each saves as soon as it is flipped. */
export function CohortSwitches({ cohortId, messagesOff, officeHoursOff }: { cohortId: string; messagesOff: boolean; officeHoursOff: boolean }) {
  const router = useRouter();
  const [off, setOff] = useState<Record<Key, boolean>>({ messagesOff, officeHoursOff });
  const [busy, setBusy] = useState<Key | null>(null);
  async function flip(key: Key, allowed: boolean) {
    setBusy(key);
    setOff(now => ({ ...now, [key]: !allowed }));
    const r = await fetch(`/api/cohorts/${cohortId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ [key]: !allowed }) }).catch(() => null);
    setBusy(null);
    if (!r?.ok) { setOff(now => ({ ...now, [key]: allowed })); return void toast.error("Could not save that. Try again."); }
    toast.success(`${WORDS[key].label} turned ${allowed ? "on" : "off"} for this cohort`);
    router.refresh();
  }
  return (
    <div className="switch-list">
      {(Object.keys(WORDS) as Key[]).map(key => (
        <label className="switch-row" key={key}>
          <span><strong>{WORDS[key].label}</strong><span>{off[key] ? WORDS[key].off : WORDS[key].on}</span></span>
          <input type="checkbox" role="switch" className="switch" checked={!off[key]} disabled={busy === key} onChange={e => flip(key, e.target.checked)} />
        </label>
      ))}
    </div>
  );
}
