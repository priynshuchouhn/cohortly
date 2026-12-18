import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Filters, Pager } from "@/components/pager";
import { LocalTime } from "@/components/date-time-input";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Audit } from "@/lib/models";
import { escapeRegex, pageOf } from "@/lib/listing";

export const dynamic = "force-dynamic";

type Params = Record<string, string | string[] | undefined>;
type Entry = { _id: unknown; actorName?: string; action: string; summary?: string; targetType?: string; targetId?: unknown; createdAt: Date };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

const AREAS = [["attendance", "Attendance"], ["absence", "Absences"], ["person", "People and passwords"], ["submission", "Evaluations"], ["extension", "Extensions"], ["assignment", "Assignments"], ["session", "Sessions"], ["cohort", "Cohorts"], ["module", "Curriculum"], ["settings", "Settings"], ["discussion", "Discussion"]];
const linkFor = (e: Entry) => (e.targetType === "Submission" ? `/submissions/${e.targetId}` : e.targetType === "Session" ? `/sessions/${e.targetId}` : e.targetType === "Assignment" ? `/assignments/${e.targetId}` : null);

export default async function AuditLog({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role !== "ADMIN") redirect("/dashboard");
  const params = await searchParams;
  await connectDb();
  const query: Record<string, unknown> = { institutionId: me.institutionId };
  const area = one(params.action), q = one(params.q);
  if (area) query.action = new RegExp(`^${escapeRegex(area.slice(0, 40))}`);
  if (q) { const rx = new RegExp(escapeRegex(q.slice(0, 80)), "i"); query.$or = [{ summary: rx }, { actorName: rx }]; }
  const { page, skip, limit } = pageOf(params);
  const [entries, total]: [Entry[], number] = await Promise.all([Audit.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), Audit.countDocuments(query)]);

  return (
    <>
      <PageHeader title="Audit log" subtitle="Who changed what, newest first. Entries cannot be edited." back={{ href: "/settings", label: "Settings" }} />
      <Filters path="/audit" active={Boolean(area || q)}>
        <input type="search" name="q" defaultValue={q} placeholder="Search by person or detail" aria-label="Search by person or detail" />
        <select name="action" defaultValue={area} aria-label="Area"><option value="">Everything</option>{AREAS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
      </Filters>
      <div className="table-wrap">
        <table>
          <thead><tr><th>When</th><th>Who</th><th>What</th><th>Action</th></tr></thead>
          <tbody>
            {entries.length ? entries.map(e => {
              const href = linkFor(e);
              return (
                <tr key={String(e._id)}>
                  <td style={{ whiteSpace: "nowrap" }}><LocalTime value={new Date(e.createdAt).toISOString()} /></td>
                  <td>{e.actorName ?? "System"}</td>
                  <td>{href ? <Link className="row-link" href={href}>{e.summary}</Link> : e.summary}</td>
                  <td><span className="pill grey">{e.action}</span></td>
                </tr>
              );
            }) : <tr><td colSpan={4} className="empty">{area || q ? "Nothing matches these filters." : "Nothing has been recorded yet."}</td></tr>}
          </tbody>
        </table>
      </div>
      <Pager path="/audit" params={params} page={page} total={total} noun="entries" />
    </>
  );
}
