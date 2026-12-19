"use client";
import { useState } from "react";
import { X } from "lucide-react";

type Option = { id: string; name: string };

/** Choose a cohort's instructors from a dropdown, one at a time; each choice shows below and can be taken off again. */
export function InstructorPicker({ instructors, selected = [] }: { instructors: Option[]; selected?: string[] }) {
  const [ids, setIds] = useState(selected.filter(id => instructors.some(i => i.id === id)));
  const left = instructors.filter(i => !ids.includes(i.id));
  return (
    <div className="field">
      <label htmlFor="instructor-add">Instructors</label>
      <select id="instructor-add" value="" disabled={left.length === 0} onChange={e => { if (e.target.value) setIds([...ids, e.target.value]); }}>
        <option value="">{instructors.length === 0 ? "No instructors yet. Add one on the Instructors page." : left.length === 0 ? "Every instructor is on this cohort" : ids.length ? "Add another instructor…" : "Select an instructor…"}</option>
        {left.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
      </select>
      {ids.length > 0 && (
        <ul className="picked">
          {ids.map(id => (
            <li key={id}>{instructors.find(i => i.id === id)?.name}<button type="button" aria-label={`Remove ${instructors.find(i => i.id === id)?.name}`} onClick={() => setIds(ids.filter(x => x !== id))}><X size={14} aria-hidden="true" /></button></li>
          ))}
        </ul>
      )}
      {/* The form sends this list; the dropdown above only adds to it. */}
      <input type="hidden" name="instructorIds" data-json="" value={JSON.stringify(ids)} readOnly />
    </div>
  );
}
