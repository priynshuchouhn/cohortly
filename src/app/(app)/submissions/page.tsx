import { redirect } from "next/navigation";
import Link from "next/link";
import { CircleCheck, ClipboardCheck, Hourglass, Inbox, MessageSquareWarning, UsersRound } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Assignment, Cohort, PeerReview, Submission } from "@/lib/models";
import { Pager } from "@/components/pager";
import { Filters } from "@/components/filters";
import { pageOf, submissionFilter } from "@/lib/listing";
import { staffCohortIds, submissionScope } from "@/lib/services";

import { StatusPill } from "@/components/status-pill";
// Stored in capitals; shown the way people write them.
const LANGUAGE: Record<string, string> = { PYTHON: "Python", JAVASCRIPT: "JavaScript", TYPESCRIPT: "TypeScript", JAVA: "Java", CPP: "C++", C: "C", GO: "Go", RUST: "Rust", CSHARP: "C#", KOTLIN: "Kotlin", SWIFT: "Swift", TEXT: "Written answer" };

export const dynamic = "force-dynamic";

type Row = { _id: unknown; late?: boolean; language: string; status: string; versions: unknown[]; evaluation?: { marks?: number }; similarityFlags?: unknown[]; assignmentId?: { title?: string }; studentId?: { name?: string } };

type Params = Record<string, string | string[] | undefined>;
type Option = { _id: unknown; name?: string; title?: string };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function Submissions({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const me = await currentUser();
  if (!me) redirect("/login");
  const student = me.role === "STUDENT";
  await connectDb();
  const scope = await submissionScope(me);
  const conditions = { $and: [scope, submissionFilter(params)] };
  // The summary counts everything the viewer can see, whatever filter the table has on.
  const countOf = (status?: string) => Submission.countDocuments(status ? { $and: [scope, submissionFilter({ status })] } : scope);
  const [all, waiting, approved, changes] = await Promise.all([countOf(), countOf("waiting"), countOf("APPROVED"), countOf("CHANGES_REQUESTED")]);
  const status = one(params.status);
  const TILES = [
    { key: "", label: student ? "submitted in all" : "submissions in all", value: all, icon: Inbox },
    { key: "waiting", label: "waiting for review", value: waiting, icon: Hourglass },
    { key: "APPROVED", label: "approved", value: approved, icon: CircleCheck },
    { key: "CHANGES_REQUESTED", label: student ? "need changes from you" : "sent back for changes", value: changes, icon: MessageSquareWarning },
  ];
  const { page, skip, limit } = pageOf(params);
  const cohortIds = await staffCohortIds(me);
  const inCohorts = { institutionId: me.institutionId, ...(cohortIds ? { cohortId: { $in: cohortIds } } : {}) };
  const [items, total, assignments, cohorts]: [Row[], number, Option[], Option[]] = await Promise.all([
    Submission.find(conditions).populate("studentId", "name").populate("assignmentId", "title").sort({ updatedAt: -1 }).skip(skip).limit(limit).lean(),
    Submission.countDocuments(conditions),
    Assignment.find(inCohorts).select("title").sort({ title: 1 }).lean(),
    student ? [] : Cohort.find({ institutionId: me.institutionId, ...(cohortIds ? { _id: { $in: cohortIds } } : {}) }).select("name").sort({ name: 1 }).lean(),
  ]);
  const filtered = ["status", "cohort", "assignment", "late", "flagged"].some(k => one(params[k]));
  const reviews: { _id: unknown; status: string; submissionId: unknown; assignmentId?: { title?: string } }[] = student
    ? await PeerReview.find({ reviewerId: me.id }).populate("assignmentId", "title").sort({ status: -1, createdAt: -1 }).lean()
    : [];
  return (
    <>
      <PageHeader
        title={student ? "My submissions" : "Review queue"}
        subtitle={student ? "Every solution you have sent in, and the feedback on it" : "Student solutions. Open one to read the code and give feedback."}
        action={student ? <Link className="button" href="/assignments">Submit a solution</Link> : undefined}
      />
      <nav className="stat-strip stat-links" aria-label="Show by status">
        {TILES.map(({ key, label, value, icon: Icon }) => (
          <Link key={key} href={key ? `/submissions?status=${key}` : "/submissions"} className={status === key && (key || !filtered) ? "active" : undefined} aria-current={status === key && (key || !filtered) ? "true" : undefined}>
            <span><Icon aria-hidden="true" /></span><strong>{value}</strong>{label}
          </Link>
        ))}
      </nav>
      {reviews.length > 0 && (
        <div className="panel sub-reviews" style={{ marginBottom: 18 }}>
          <div className="panel-head"><h2><span className="head-icon"><UsersRound aria-hidden="true" /></span>Reviews for you to do</h2><span className="metric-note">{reviews.filter(r => r.status === "PENDING").length} pending</span></div>
          <div className="problem-list">
            {reviews.map(r => (
              <div className="problem" key={String(r._id)}>
                <Link className="row-link" href={`/submissions/${r.submissionId}`}>A classmate&apos;s solution · {r.assignmentId?.title ?? "Assignment"}</Link>
                <span className={`pill ${r.status === "PENDING" ? "blue" : ""}`}>{r.status === "PENDING" ? "review needed" : "reviewed"}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <Filters path="/submissions" active={filtered}>
        <select name="status" defaultValue={one(params.status)} aria-label="Status">
          <option value="">Any status</option>
          <option value="waiting">Waiting for review</option>
          <option value="APPROVED">Approved</option>
          <option value="CHANGES_REQUESTED">Changes requested</option>
          <option value="REJECTED">Rejected</option>
        </select>
        {cohorts.length > 1 && <select name="cohort" defaultValue={one(params.cohort)} aria-label="Cohort"><option value="">All cohorts</option>{cohorts.map(c => <option key={String(c._id)} value={String(c._id)}>{c.name}</option>)}</select>}
        <select name="assignment" defaultValue={one(params.assignment)} aria-label="Assignment"><option value="">All assignments</option>{assignments.map(a => <option key={String(a._id)} value={String(a._id)}>{a.title}</option>)}</select>
        <label className="check"><input type="checkbox" name="late" value="1" defaultChecked={one(params.late) === "1"} /> Late</label>
        {!student && <label className="check"><input type="checkbox" name="flagged" value="1" defaultChecked={one(params.flagged) === "1"} /> Similarity flag</label>}
      </Filters>
      <div className="table-wrap sub-table">
        <table>
          <thead>
            <tr><th>Assignment</th>{!student && <th>Student</th>}<th>Language</th><th>Attempts</th><th>Status</th><th>Marks</th></tr>
          </thead>
          <tbody>
            {items.length ? items.map(s => (
              <tr key={String(s._id)}>
                <td><Link className="row-link" href={`/submissions/${s._id}`}>{s.assignmentId?.title || "Assignment"}</Link></td>
                {!student && <td><span className="who"><span className="avatar" aria-hidden="true">{(s.studentId?.name ?? "?").trim().charAt(0).toUpperCase()}</span>{s.studentId?.name}</span>{s.similarityFlags?.length ? <> <span className="pill amber">similar to {s.similarityFlags.length}</span></> : null}</td>}
                <td><span className="lang-chip">{LANGUAGE[s.language] ?? s.language}</span></td>
                <td className="num">{s.versions.length}</td>
                <td><StatusPill status={s.status} />{s.late && <> <span className="pill grey">late</span></>}</td>
                <td>{typeof s.evaluation?.marks === "number" ? <span className="marks"><span className="track" aria-hidden="true"><span style={{ width: `${Math.max(0, Math.min(100, s.evaluation.marks))}%` }} /></span><b>{s.evaluation.marks}</b>/100</span> : <span className="muted">—</span>}</td>
              </tr>
            )) : <tr><td colSpan={student ? 5 : 6} className="empty"><ClipboardCheck aria-hidden="true" />{filtered ? "Nothing matches these filters." : student ? "You have not submitted anything yet. Pick a problem from Assignments to start." : "No student has submitted work yet."}</td></tr>}
          </tbody>
        </table>
      </div>
      <Pager path="/submissions" params={params} page={page} total={total} noun="submissions" />
    </>
  );
}
