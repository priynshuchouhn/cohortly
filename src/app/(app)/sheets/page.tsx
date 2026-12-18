import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Modal } from "@/components/modal";
import { ApiForm } from "@/components/api-form";
import { currentUser } from "@/lib/auth";
import { listSheets } from "@/lib/sheets";

export const dynamic = "force-dynamic";

const Req = () => <b className="req" aria-hidden="true">*</b>;

export default async function SheetsPage() {
  const me = await currentUser();
  if (!me) redirect("/login");
  const student = me.role === "STUDENT";
  const sheets = await listSheets(me);
  return (
    <>
      <PageHeader title="Problem sheets" subtitle={student ? "Curated lists by company and topic. Tick problems off as you solve them." : "Curated lists by company or topic that students tick through at their own pace."}
        action={!student && (
          <Modal label="New sheet" title="New problem sheet">
            <ApiForm action="/api/sheets" submitLabel="Create sheet" success="Sheet created">
              <label className="field"><span>Title<Req /></span><input name="title" required minLength={2} maxLength={80} placeholder="Amazon: arrays and strings" /></label>
              <div className="form-row">
                <label className="field">Company or topic<input name="tag" maxLength={30} placeholder="Amazon" data-empty="null" /></label>
                <label className="field">Visible to students<select name="status" defaultValue="PUBLISHED"><option value="PUBLISHED">Yes, straight away</option><option value="DRAFT">Not yet (draft)</option></select></label>
              </div>
              <label className="field">What it is for<input name="description" maxLength={300} placeholder="The questions that come up most in first rounds" data-empty="null" /></label>
              <label className="field">Problems<span className="optional">one per line: title | link | easy, medium or hard. A link on its own is enough.</span>
                <textarea name="problems" rows={8} placeholder={"Two Sum | https://leetcode.com/problems/two-sum/ | easy\nhttps://leetcode.com/problems/group-anagrams/\nTrapping Rain Water | hard"} />
              </label>
            </ApiForm>
          </Modal>
        )} />
      {sheets.length === 0
        ? <div className="panel"><div className="empty"><h2>No problem sheets yet</h2><p>{student ? "Your instructors have not shared a sheet yet." : "Create one and paste in the problems, one per line."}</p></div></div>
        : (
          <div className="sheet-grid">
            {sheets.map(s => (
              <Link key={s.id} href={`/sheets/${s.id}`} className="panel sheet-card">
                <span className="sheet-card-top">{s.tag ? <span className="sheet-tag">{s.tag}</span> : <span />}{s.status === "DRAFT" && <span className="pill grey">Draft</span>}</span>
                <strong>{s.title}</strong>
                {s.description && <span className="sheet-about">{s.description}</span>}
                <span className="metric-note">{s.total} {s.total === 1 ? "problem" : "problems"}{s.total ? ` · ${s.easy} easy, ${s.medium} medium, ${s.hard} hard` : ""}</span>
                {student
                  ? <span className="sheet-progress"><span className="track" role="img" aria-label={`${s.done} of ${s.total} solved`}><span style={{ width: `${s.total ? (s.done / s.total) * 100 : 0}%` }} /></span><b>{s.done}/{s.total}</b></span>
                  : <span className="metric-note">{s.started === 0 ? "No student has started it" : `${s.started} ${s.started === 1 ? "student has" : "students have"} started`}</span>}
              </Link>
            ))}
          </div>
        )}
    </>
  );
}
