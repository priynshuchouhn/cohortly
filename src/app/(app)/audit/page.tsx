import Link from "next/link";
import { redirect } from "next/navigation";
import { BookOpen, CalendarClock, CalendarDays, ChevronLeft, ClipboardCheck, ClipboardList, FileCheck2, History, Layers, Lock, type LucideIcon, Megaphone, MessagesSquare, ScrollText, Settings, UserCog } from "lucide-react";
import { Pager } from "@/components/pager";
import { Filters } from "@/components/filters";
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

// The first part of an action ("module.delete") is its area; each area has an icon.
const AREA_ICON: Record<string, LucideIcon> = { attendance: ClipboardCheck, absence: ClipboardCheck, person: UserCog, submission: FileCheck2, extension: CalendarClock, assignment: ClipboardList, practice: ClipboardList, sheet: ClipboardList, quiz: ClipboardList, mock: MessagesSquare, session: CalendarDays, office: CalendarDays, cohort: Layers, module: BookOpen, course: BookOpen, settings: Settings, discussion: MessagesSquare, announcement: Megaphone };
/** Removals read as red, additions as green, everything else as a plain change. */
const toneOf = (action: string) => (/\.(delete|remove|clear)$/.test(action) ? "low" : /\.(create|add|post|import|open)$/.test(action) ? "good" : "mid");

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
    <div className="dash audit-page">
      <header className="dash-hero">
        <div className="dash-glow" aria-hidden="true" />
        <div>
          <Link className="back-link" href="/settings"><ChevronLeft aria-hidden="true" />Settings</Link>
          <span className="dash-date"><ScrollText aria-hidden="true" />Audit log</span>
          <h1>Who changed what</h1>
          <p>Newest first. Entries cannot be edited.</p>
        </div>
        <ul className="dash-chips">
          <li><History aria-hidden="true" />{total} {total === 1 ? "entry" : "entries"}{area || q ? " match" : ""}</li>
          <li><Lock aria-hidden="true" />Read only</li>
        </ul>
      </header>
      <Filters path="/audit" active={Boolean(area || q)}>
        <input type="search" name="q" defaultValue={q} placeholder="Search by person or detail" aria-label="Search by person or detail" />
        <select name="action" defaultValue={area} aria-label="Area"><option value="">Everything</option>{AREAS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
      </Filters>
      <div className="table-wrap sub-table audit-table">
        <table>
          <thead><tr><th>When</th><th>Who</th><th>What</th><th>Action</th></tr></thead>
          <tbody>
            {entries.length ? entries.map(e => {
              const href = linkFor(e);
              const Icon = AREA_ICON[e.action.split(".")[0]] ?? History;
              const who = e.actorName ?? "System";
              return (
                <tr key={String(e._id)}>
                  <td style={{ whiteSpace: "nowrap" }}><LocalTime value={new Date(e.createdAt).toISOString()} /></td>
                  <td><span className="who"><span className={`avatar${e.actorName ? "" : " off"}`} aria-hidden="true">{who.trim().charAt(0).toUpperCase()}</span><strong>{who}</strong></span></td>
                  <td>{href ? <Link className="row-link" href={href}>{e.summary}</Link> : e.summary}</td>
                  <td><span className={`audit-action ${toneOf(e.action)}`}><Icon aria-hidden="true" />{e.action}</span></td>
                </tr>
              );
            }) : <tr><td colSpan={4} className="empty">{area || q ? "Nothing matches these filters." : "Nothing has been recorded yet."}</td></tr>}
          </tbody>
        </table>
      </div>
      <Pager path="/audit" params={params} page={page} total={total} noun="entries" />
    </div>
  );
}
