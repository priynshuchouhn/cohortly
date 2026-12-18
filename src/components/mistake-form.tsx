import { ApiForm } from "./api-form";
import { MISTAKE_CATEGORIES } from "@/lib/learn";

/** One line on what went wrong, filed under a kind of mistake so repeats stand out. */
export function MistakeForm({ submissionId }: { submissionId?: string }) {
  return (
    <ApiForm action="/api/mistakes" submitLabel="Add to my journal" success="Added to your mistake journal">
      {submissionId ? <input type="hidden" name="submissionId" value={submissionId} /> : <label className="field">Problem <input name="problemTitle" maxLength={160} placeholder="Two Sum" /></label>}
      <label className="field"><span>What kind of mistake was it?<b className="req" aria-hidden="true">*</b></span><select name="category" required defaultValue="">
          <option value="" disabled>Choose one</option>
          {MISTAKE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </label>
      <label className="field"><span>What went wrong, in one line<b className="req" aria-hidden="true">*</b></span><textarea name="note" rows={2} minLength={3} maxLength={500} required placeholder="Forgot the empty array case" /></label>
    </ApiForm>
  );
}
