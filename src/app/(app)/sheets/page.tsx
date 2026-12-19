import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, CircleCheck, EyeOff, ListChecks, NotebookText, Sparkles, Users } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Modal } from "@/components/modal";
import { ApiForm } from "@/components/api-form";
import { currentUser } from "@/lib/auth";
import { ActionButton } from "@/components/action-button";
import { listSheets } from "@/lib/sheets";
import { PRESETS, PRESET_KEYS, presetProblems } from "@/lib/sheet-presets";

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
          <>
          <Modal label={<><Sparkles size={16} aria-hidden="true" />Ready-made sheets</>} title="Ready-made sheets" secondary>
            <p className="metric-note" style={{ margin: "0 0 14px" }}>Well-known interview lists, grouped by topic. Adding one shows it to students straight away; you can edit or unpublish it afterwards.</p>
            <ul className="preset-list">
              {PRESET_KEYS.map(key => {
                const have = sheets.some(s => s.title === PRESETS[key].title);
                return (
                  <li key={key}>
                    <span className="head-icon" aria-hidden="true"><NotebookText /></span>
                    <span className="preset-text"><strong>{PRESETS[key].title}</strong><span className="metric-note">{presetProblems(key).length} problems. {PRESETS[key].description}</span></span>
                    {have ? <span className="pill">Added</span> : <ActionButton action="/api/sheets" body={{ preset: key }} label="Add" className="button small" success={`${PRESETS[key].title} added`} />}
                  </li>
                );
              })}
            </ul>
          </Modal>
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
          </>
        )} />
      {sheets.length === 0
        ? <div className="panel"><div className="empty"><h2>No problem sheets yet</h2><p>{student ? "Your instructors have not shared a sheet yet." : "Add a ready-made sheet such as Blind 75, or create one and paste in the problems."}</p></div></div>
        : (
          <>
          <ul className="stat-strip" aria-label="Summary">
            <li><span><NotebookText aria-hidden="true" /></span><strong>{sheets.length}</strong>{sheets.length === 1 ? "sheet" : "sheets"}</li>
            <li><span><ListChecks aria-hidden="true" /></span><strong>{sheets.reduce((n, s) => n + s.total, 0)}</strong>problems in all</li>
            {student
              ? <><li><span><CircleCheck aria-hidden="true" /></span><strong>{sheets.reduce((n, s) => n + s.done, 0)}</strong>solved by you</li><li><span><NotebookText aria-hidden="true" /></span><strong>{sheets.filter(s => s.total > 0 && s.done === s.total).length}</strong>sheets finished</li></>
              : <><li><span><Users aria-hidden="true" /></span><strong>{sheets.filter(s => s.started > 0).length}</strong>started by students</li><li><span><EyeOff aria-hidden="true" /></span><strong>{sheets.filter(s => s.status === "DRAFT").length}</strong>drafts</li></>}
          </ul>
          <div className="sheet-grid">
            {sheets.map(s => (
              <Link key={s.id} href={`/sheets/${s.id}`} className={`panel sheet-card rich${s.status === "DRAFT" ? " draft" : student && s.total > 0 && s.done === s.total ? " complete" : ""}`}>
                <span className="sheet-card-top">{s.tag ? <span className="sheet-tag">{s.tag}</span> : <span />}{s.status === "DRAFT" && <span className="pill grey">Draft</span>}</span>
                <strong>{s.title}</strong>
                {s.description && <span className="sheet-about">{s.description}</span>}
                <span className="sheet-counts"><b>{s.total} {s.total === 1 ? "problem" : "problems"}</b>{s.total > 0 && <span className="lc-counts" title={`${s.easy} easy, ${s.medium} medium, ${s.hard} hard`}><i className="easy">{s.easy}</i><i className="medium">{s.medium}</i><i className="hard">{s.hard}</i></span>}</span>
                {student
                  ? <span className="sheet-progress"><span className="track" role="img" aria-label={`${s.done} of ${s.total} solved`}><span style={{ width: `${s.total ? (s.done / s.total) * 100 : 0}%` }} /></span><b>{s.done}/{s.total}</b></span>
                  : <span className="metric-note sheet-started"><Users aria-hidden="true" />{s.started === 0 ? "No student has started it" : `${s.started} ${s.started === 1 ? "student has" : "students have"} started`}</span>}
                <span className="sheet-open">Open sheet<ArrowRight aria-hidden="true" /></span>
              </Link>
            ))}
          </div>
          </>
        )}
    </>
  );
}
