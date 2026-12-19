import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft, ExternalLink, ListChecks, NotebookText, Tag, Users } from "lucide-react";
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
  // Ready-made sheets carry a topic on each problem; those are shown under topic headings, in the order they first appear.
  const groups: { topic: string; problems: ((typeof sheet.problems)[number] & { n: number })[] }[] = [];
  sheet.problems.forEach((p, i) => {
    const topic = p.topic ?? "";
    const group = groups.find(g => g.topic === topic) ?? groups[groups.push({ topic, problems: [] }) - 1];
    group.problems.push({ ...p, n: i + 1 });
  });
  return (
    <div className="dash module-page session-page sheet-page">
      <header className={`module-hero${sheet.status === "DRAFT" ? " cancelled" : ""}`}>
        <div className="dash-glow" aria-hidden="true" />
        <div className="module-hero-main">
          <Link className="back-link" href="/sheets"><ChevronLeft aria-hidden="true" />Problem sheets</Link>
          <div className="module-hero-title">
            <span className="module-num" aria-hidden="true"><NotebookText /></span>
            <div>
              <span className="session-status">{sheet.status === "DRAFT" ? "Draft, hidden from students" : sheet.tag || "Problem sheet"}</span>
              <h1>{sheet.title}</h1>
            </div>
          </div>
          {sheet.description && <p className="hero-about">{sheet.description}</p>}
          <ul className="dash-chips">
            {sheet.tag && sheet.status === "DRAFT" && <li><Tag aria-hidden="true" />{sheet.tag}</li>}
            <li><ListChecks aria-hidden="true" />{total} {total === 1 ? "problem" : "problems"}</li>
            {!student && <li><Users aria-hidden="true" />{sheet.started} of {sheet.students} students started</li>}
          </ul>
        </div>
        {student && total > 0 && (
          <div className="module-hero-side" role="status">
            <div className="ring" style={{ "--p": Math.round((done / total) * 100) } as React.CSSProperties} aria-hidden="true"><span>{Math.round((done / total) * 100)}%</span></div>
            <div><strong>{done} of {total} solved</strong><span>{done === total ? "All solved. Well done." : "Your progress"}</span></div>
          </div>
        )}
        {!student && (
          <div className="dash-actions">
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
          </div>
        )}
      </header>

      <section className="panel sheet-panel">
        {total > 0 && <div className="panel-head"><h2><span className="head-icon"><ListChecks aria-hidden="true" /></span>Problems<b className="count">{total}</b></h2></div>}
        {total === 0
          ? <div className="empty"><h2>No problems on this sheet yet</h2><p>{student ? "Your instructor is still putting it together." : "Use Add problems and paste them in, one per line."}</p></div>
          : (
            groups.map(group => (
              <div key={group.topic || "all"} className="sheet-group">
                {group.topic && <h3 className="sheet-topic">{group.topic}<span>{student ? `${group.problems.filter(p => p.done).length}/${group.problems.length}` : group.problems.length}</span></h3>}
                <ol className="sheet-problems">
                  {group.problems.map(p => (
                    <li key={p.id} className={p.done ? "done" : undefined}>
                      {student ? <SheetTick sheetId={id} problemId={p.id} done={Boolean(p.done)} title={p.title} /> : <span className="sheet-number" aria-hidden="true">{p.n}</span>}
                      <span className="sheet-problem-name">
                        {p.url ? <a className="row-link" href={p.url} target="_blank" rel="noopener noreferrer">{p.title} <ExternalLink size={13} aria-hidden="true" /><span className="sr-only">(opens in a new tab)</span></a> : <strong>{p.title}</strong>}
                      </span>
                      <span className={`pill ${tone(p.difficulty)}`}>{p.difficulty.toLowerCase()}</span>
                      {!student && <span className="metric-note sheet-solved">{p.solvedBy} solved</span>}
                      {!student && <ActionButton action={action} method="PATCH" body={{ removeProblem: p.id }} label="Remove" className="plain-button link" success="Removed" confirm={`Remove "${p.title}" from this sheet?`} />}
                    </li>
                  ))}
                </ol>
              </div>
            ))
          )}
        {student && total > 0 && <p className="metric-note" style={{ margin: "12px 0 0" }}>Ticks are your own record. They do not count toward marks or the leaderboard.</p>}
      </section>
    </div>
  );
}
