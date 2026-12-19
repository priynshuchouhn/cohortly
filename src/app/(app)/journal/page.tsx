import { redirect } from "next/navigation";
import Link from "next/link";
import { BarChart3, CalendarDays, Flame, Layers, NotebookPen, ScrollText } from "lucide-react";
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
  // Each kind of mistake keeps one colour across the chart and the entries, so a pattern is visible at a glance.
  const tone = new Map(counts.map((c, i) => [c.category, i % 5]));
  const weekAgo = new Date().getTime() - 7 * 86_400_000;
  const thisWeek = entries.filter(e => new Date(e.createdAt).getTime() >= weekAgo).length;
  return (
    <>
      <PageHeader title="Mistake journal" subtitle="One line each time something goes wrong. Read it before a quiz or an interview." action={<Modal label="Add an entry" title="Add to your journal"><MistakeForm /></Modal>} />
      {entries.length === 0 ? (
        <div className="panel empty"><h2>No entries yet</h2><p>When a solution comes back with changes requested, note what went wrong. After a few, the same mistakes start to show up, and those are the ones worth fixing.</p></div>
      ) : (
        <>
        <ul className="stat-strip" aria-label="Summary">
          <li><span><NotebookPen aria-hidden="true" /></span><strong>{entries.length}</strong>{entries.length === 1 ? "entry" : "entries"}</li>
          <li><span><CalendarDays aria-hidden="true" /></span><strong>{thisWeek}</strong>added in the last 7 days</li>
          <li><span><Layers aria-hidden="true" /></span><strong>{counts.length}</strong>{counts.length === 1 ? "kind of mistake" : "kinds of mistake"}</li>
          <li><span><Flame aria-hidden="true" /></span><strong>{counts[0]?.count ?? 0}</strong>times: {counts[0]?.category ?? "none yet"}</li>
        </ul>
        <div className="side-grid side-first journal">
          <section className="panel">
            <div className="panel-head"><h2><span className="head-icon"><BarChart3 aria-hidden="true" /></span>What trips you up most</h2></div>
            <ul className="bar-list">
              {counts.map(c => <li key={c.category} className={`tone-${tone.get(c.category)}`}><span>{c.category}</span><span className="track"><i style={{ width: `${(c.count / most) * 100}%` }} /></span><b>{c.count}</b></li>)}
            </ul>
            {counts.length > 0 && <p className="journal-tip"><Flame aria-hidden="true" /><span>Start with <b>{counts[0].category.toLowerCase()}</b>. It accounts for {Math.round((counts[0].count / entries.length) * 100)}% of your entries.</span></p>}
          </section>
          <section className="panel">
            <div className="panel-head"><h2><span className="head-icon"><ScrollText aria-hidden="true" /></span>Entries<b className="count">{entries.length}</b></h2></div>
            <ol className="journal-list">
              {entries.map(e => (
                <li className={`tone-${tone.get(e.category) ?? 0}`} key={String(e._id)}>
                  <div>
                    <span className="journal-tag">{e.category}</span>
                    <strong>{e.note}</strong>
                    <div className="metric-note">{e.problemTitle ? <>{e.submissionId ? <Link className="link" href={`/submissions/${e.submissionId}`}>{e.problemTitle}</Link> : e.problemTitle} · </> : null}<LocalTime value={new Date(e.createdAt).toISOString()} time={false} /></div>
                  </div>
                  <ActionButton action={`/api/mistakes/${e._id}`} method="DELETE" label="Remove" className="plain-button link" confirm="Remove this entry?" success="Removed" />
                </li>
              ))}
            </ol>
          </section>
        </div>
        </>
      )}
    </>
  );
}
