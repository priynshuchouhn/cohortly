import { redirect } from "next/navigation";
import { format } from "date-fns";
import { Brain, CalendarClock, CircleCheck, ExternalLink, Hourglass, PartyPopper, Repeat } from "lucide-react";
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
  // One dot per round: filled for rounds already passed, ringed for the one that is due.
  const rounds = (stage: number) => (
    <span className="rounds" role="img" aria-label={`Round ${stage + 1} of ${REVISION_GAPS.length}`}>
      {REVISION_GAPS.map((gap, i) => <i key={gap} className={i < stage ? "done" : i === stage ? "now" : undefined} />)}
    </span>
  );
  return (
    <>
      <PageHeader title="Revision" subtitle={`Problems you solved come back after ${REVISION_GAPS.join(", ").replace(/, (\d+)$/, " and $1")} days. Solve each again from memory, without looking at your old code.`} />
      <ul className="stat-strip" aria-label="Summary">
        <li><span><Brain aria-hidden="true" /></span><strong>{due.length}</strong>due now</li>
        <li><span><CircleCheck aria-hidden="true" /></span><strong>{learned}</strong>learned for good</li>
        <li><span><Hourglass aria-hidden="true" /></span><strong>{later.length}</strong>coming up later</li>
        <li><span><Repeat aria-hidden="true" /></span><strong>{REVISION_GAPS.length}</strong>rounds: after {REVISION_GAPS.join(", ")} days</li>
      </ul>
      <div className={`revision ${later.length > 0 ? "side-grid" : "stack"}`}>
      <section className="panel">
        <div className="panel-head"><h2><span className="head-icon"><Brain aria-hidden="true" /></span>Due now{due.length > 0 && <b className="count">{due.length}</b>}</h2></div>
        {due.length ? (
          <div className="review-list">
            {due.map(r => (
              <div className="review-item due-card" key={String(r._id)}>
                <div>{title(r)}<div className="metric-note round-line">{rounds(r.stage)}Round {r.stage + 1} of {REVISION_GAPS.length}</div></div>
                <span className="actions">
                  <ActionButton action={`/api/revisions/${r._id}`} body={{ remembered: true }} label="Solved it from memory" className="button" success={r.stage + 1 >= REVISION_GAPS.length ? "Learned for good" : `Nice. Back in ${REVISION_GAPS[r.stage + 1]} days.`} />
                  <ActionButton action={`/api/revisions/${r._id}`} body={{ remembered: false }} label="Had to look it up" success={`No problem. It will come back in ${REVISION_GAPS[0]} days.`} />
                </span>
              </div>
            ))}
          </div>
        ) : <div className="empty revision-empty"><PartyPopper aria-hidden="true" />{later.length || learned ? "Nothing due today. Come back when the next one is ready." : "Nothing here yet. Once a solution of yours is approved, it will come back for revision three days later."}</div>}
      </section>
      {later.length > 0 && (
        <section className="panel">
          <div className="panel-head"><h2><span className="head-icon"><CalendarClock aria-hidden="true" /></span>Coming up<b className="count">{later.length}</b></h2></div>
          <div className="review-list">
            {later.map(r => (
              <div className="review-item later-row" key={String(r._id)}>
                <span className="hero-date small" aria-hidden="true"><strong>{format(new Date(r.dueAt), "dd")}</strong><span>{format(new Date(r.dueAt), "MMM")}</span></span>
                <div>{title(r)}<div className="metric-note round-line">{rounds(r.stage)}Round {r.stage + 1} · due <LocalTime value={new Date(r.dueAt).toISOString()} time={false} /></div></div>
              </div>
            ))}
          </div>
        </section>
      )}
      </div>
    </>
  );
}
