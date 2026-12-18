import { notFound, redirect } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Modal } from "@/components/modal";
import { ApiForm } from "@/components/api-form";
import { ActionButton } from "@/components/action-button";
import { SheetTick } from "@/components/sheet-tick";
import { currentUser } from "@/lib/auth";
import { HttpError } from "@/lib/http";
import { getSheet } from "@/lib/sheets";

export const dynamic = "force-dynamic";

const tone = (difficulty: string) => (difficulty === "HARD" ? "red" : difficulty === "MEDIUM" ? "amber" : "");

export default async function SheetPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me) redirect("/login");
  const { id } = await params;
  const sheet = await getSheet(me, id).catch(error => { if (error instanceof HttpError) notFound(); throw error; });
  const student = me.role === "STUDENT";
  const total = sheet.problems.length;
  const done = sheet.problems.filter(p => p.done).length;
  const action = `/api/sheets/${id}`;
  return (
    <>
      <PageHeader title={sheet.title} back={{ href: "/sheets", label: "Problem sheets" }}
        subtitle={[sheet.tag, sheet.description, sheet.status === "DRAFT" ? "Draft, hidden from students" : null].filter(Boolean).join(" · ") || undefined}
        action={!student && (
          <>
            <Modal label="Add problems" title="Add problems">
              <ApiForm action={action} method="PATCH" submitLabel="Add to sheet" success="Problems added">
              <label className="field"><span>Problems<b className="req" aria-hidden="true">*</b></span><span className="optional">one per line: title | link | easy, medium or hard. A link on its own is enough.</span>
                <textarea name="problems" rows={8} required placeholder={"Two Sum | https://leetcode.com/problems/two-sum/ | easy\nhttps://leetcode.com/problems/group-anagrams/\nTrapping Rain Water | hard"} />
              </label>
              </ApiForm>
            </Modal>
            <Modal label="Edit" title="Edit sheet" secondary>
              <ApiForm action={action} method="PATCH" submitLabel="Save changes" success="Sheet updated">
                <label className="field"><span>Title<b className="req" aria-hidden="true">*</b></span><input name="title" required minLength={2} maxLength={80} defaultValue={sheet.title} /></label>
                <label className="field">Company or topic<input name="tag" maxLength={30} defaultValue={sheet.tag ?? ""} data-empty="null" /></label>
                <label className="field">What it is for<input name="description" maxLength={300} defaultValue={sheet.description ?? ""} data-empty="null" /></label>
              </ApiForm>
            </Modal>
            <ActionButton action={action} method="PATCH" body={{ status: sheet.status === "DRAFT" ? "PUBLISHED" : "DRAFT" }} label={sheet.status === "DRAFT" ? "Publish" : "Unpublish"} success={sheet.status === "DRAFT" ? "Students can see it now" : "Hidden from students"} />
            <ActionButton action={action} method="DELETE" label="Delete" className="button danger" redirectTo="/sheets" success="Sheet deleted" confirm={`Delete "${sheet.title}"? Students lose their ticks on it. This cannot be undone.`} />
          </>
        )} />

      {total > 0 && (
        <section className="panel sheet-summary" aria-label="Progress">
          {student
            ? <><div className="progress-meta"><span>{done === total ? "All solved. Well done." : "Your progress"}</span><strong>{done} of {total} solved</strong></div><div className="track" role="img" aria-label={`${done} of ${total} solved`}><span style={{ width: `${(done / total) * 100}%` }} /></div></>
            : <div className="progress-meta"><span>{sheet.started === 0 ? "No student has started this sheet yet." : `${sheet.started} of ${sheet.students} students have started.`}</span><strong>{total} problems</strong></div>}
        </section>
      )}

      <section className="panel">
        {total === 0
          ? <div className="empty"><h2>No problems on this sheet yet</h2><p>{student ? "Your instructor is still putting it together." : "Use Add problems and paste them in, one per line."}</p></div>
          : (
            <ol className="sheet-problems">
              {sheet.problems.map((p, i) => (
                <li key={p.id} className={p.done ? "done" : undefined}>
                  {student ? <SheetTick sheetId={id} problemId={p.id} done={Boolean(p.done)} title={p.title} /> : <span className="sheet-number" aria-hidden="true">{i + 1}</span>}
                  <span className="sheet-problem-name">
                    {p.url ? <a className="row-link" href={p.url} target="_blank" rel="noopener noreferrer">{p.title} <ExternalLink size={13} aria-hidden="true" /><span className="sr-only">(opens in a new tab)</span></a> : <strong>{p.title}</strong>}
                  </span>
                  <span className={`pill ${tone(p.difficulty)}`}>{p.difficulty.toLowerCase()}</span>
                  {!student && <span className="metric-note sheet-solved">{p.solvedBy} solved</span>}
                  {!student && <ActionButton action={action} method="PATCH" body={{ removeProblem: p.id }} label="Remove" className="plain-button link" success="Removed" confirm={`Remove "${p.title}" from this sheet?`} />}
                </li>
              ))}
            </ol>
          )}
        {student && total > 0 && <p className="metric-note" style={{ margin: "12px 0 0" }}>Ticks are your own record. They do not count toward marks or the leaderboard.</p>}
      </section>
    </>
  );
}
