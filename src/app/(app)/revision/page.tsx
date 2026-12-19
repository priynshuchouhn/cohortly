import { redirect } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { ActionButton } from "@/components/action-button";
import { LocalTime } from "@/components/date-time-input";
import { currentUser } from "@/lib/auth";
import { REVISION_GAPS, revisionsFor } from "@/lib/learn";

export const dynamic = "force-dynamic";

export default async function RevisionPage() {
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role !== "STUDENT") redirect("/dashboard");
  const { due, later, learned } = await revisionsFor(me.id);
  const title = (r: { title?: string; url?: string }) => r.url ? <a className="row-link" href={r.url} target="_blank" rel="noreferrer">{r.title} <ExternalLink size={13} aria-hidden="true" /></a> : <strong>{r.title}</strong>;
  return (
    <>
      <PageHeader title="Revision" subtitle={`Problems you solved come back after ${REVISION_GAPS.join(", ").replace(/, (\d+)$/, " and $1")} days. Solve each again from memory, without looking at your old code.`} />
      <div className={later.length > 0 ? "side-grid" : "stack"}>
      <section className="panel">
        <div className="panel-head"><h2>Due now</h2><span className="metric-note">{due.length} to do · {learned} learned for good</span></div>
        {due.length ? (
          <div className="review-list">
            {due.map(r => (
              <div className="review-item" key={String(r._id)}>
                <div>{title(r)}<div className="metric-note">Round {r.stage + 1} of {REVISION_GAPS.length}</div></div>
                <span className="actions">
                  <ActionButton action={`/api/revisions/${r._id}`} body={{ remembered: true }} label="Solved it from memory" className="button" success={r.stage + 1 >= REVISION_GAPS.length ? "Learned for good" : `Nice. Back in ${REVISION_GAPS[r.stage + 1]} days.`} />
                  <ActionButton action={`/api/revisions/${r._id}`} body={{ remembered: false }} label="Had to look it up" success={`No problem. It will come back in ${REVISION_GAPS[0]} days.`} />
                </span>
              </div>
            ))}
          </div>
        ) : <div className="empty" style={{ padding: 20 }}>{later.length || learned ? "Nothing due today. Come back when the next one is ready." : "Nothing here yet. Once a solution of yours is approved, it will come back for revision three days later."}</div>}
      </section>
      {later.length > 0 && (
        <section className="panel">
          <div className="panel-head"><h2>Coming up</h2></div>
          <div className="review-list">
            {later.map(r => <div className="review-item" key={String(r._id)}><div>{title(r)}</div><span className="metric-note">Round {r.stage + 1} · due <LocalTime value={new Date(r.dueAt).toISOString()} time={false} /></span></div>)}
          </div>
        </section>
      )}
      </div>
    </>
  );
}
