"use client";
import { useState } from "react";
import { BulkUpload } from "@/components/bulk-upload";

/** Pick the cohort the assignments are for, then upload them from a CSV. */
export function AssignmentUpload({ cohorts }: { cohorts: { id: string; name: string }[] }) {
  const [cohortId, setCohortId] = useState(cohorts[0]?.id ?? "");
  return (
    <div className="form">
      <label className="field">Cohort
        <select value={cohortId} onChange={e => setCohortId(e.target.value)}>{cohorts.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      </label>
      {/* A new cohort starts the upload again: its modules and existing assignments differ. */}
      <BulkUpload key={cohortId} kind="assignments" cohortId={cohortId} />
    </div>
  );
}
