import { redirect } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Modal } from "@/components/modal";
import { ActionButton } from "@/components/action-button";
import { LocalTime } from "@/components/date-time-input";
import { MistakeForm } from "@/components/mistake-form";
import { currentUser } from "@/lib/auth";
import { mistakesFor } from "@/lib/learn";

export const dynamic = "force-dynamic";

export default async function JournalPage() {
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role !== "STUDENT") redirect("/dashboard");
  const { entries, counts } = await mistakesFor(me.institutionId, me.id);
  const most = counts[0]?.count ?? 1;
  return (
    <>
      <PageHeader title="Mistake journal" subtitle="One line each time something goes wrong. Read it before a quiz or an interview." action={<Modal label="Add an entry" title="Add to your journal"><MistakeForm /></Modal>} />
      {entries.length === 0 ? (
        <div className="panel empty"><h2>No entries yet</h2><p>When a solution comes back with changes requested, note what went wrong. After a few, the same mistakes start to show up, and those are the ones worth fixing.</p></div>
      ) : (
        <div className="side-grid side-first">
          <section className="panel">
            <div className="panel-head"><h2>What trips you up most</h2><span className="metric-note">{entries.length} {entries.length === 1 ? "entry" : "entries"}</span></div>
            <ul className="bar-list">
              {counts.map(c => <li key={c.category}><span>{c.category}</span><span className="track"><i style={{ width: `${(c.count / most) * 100}%` }} /></span><b>{c.count}</b></li>)}
            </ul>
          </section>
          <section className="panel">
            <div className="panel-head"><h2>Entries</h2></div>
            <div className="review-list">
              {entries.map(e => (
                <div className="review-item" key={String(e._id)}>
                  <div>
                    <strong>{e.note}</strong>
                    <div className="metric-note">{e.category}{e.problemTitle ? <> · {e.submissionId ? <Link className="link" href={`/submissions/${e.submissionId}`}>{e.problemTitle}</Link> : e.problemTitle}</> : null} · <LocalTime value={new Date(e.createdAt).toISOString()} time={false} /></div>
                  </div>
                  <ActionButton action={`/api/mistakes/${e._id}`} method="DELETE" label="Remove" className="plain-button link" confirm="Remove this entry?" success="Removed" />
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
