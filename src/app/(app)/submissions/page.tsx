import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { PeerReview, Submission } from "@/lib/models";
import { submissionScope } from "@/lib/services";

export const dynamic = "force-dynamic";

type Row = { _id: unknown; language: string; status: string; versions: unknown[]; evaluation?: { marks?: number }; similarityFlags?: unknown[]; assignmentId?: { title?: string }; studentId?: { name?: string } };

export default async function Submissions() {
  const me = (await currentUser())!;
  const student = me.role === "STUDENT";
  await connectDb();
  const items: Row[] = await Submission.find(await submissionScope(me)).populate("studentId", "name").populate("assignmentId", "title").sort({ updatedAt: -1 }).lean();
  const reviews: { _id: unknown; status: string; submissionId: unknown; assignmentId?: { title?: string } }[] = student
    ? await PeerReview.find({ reviewerId: me.id }).populate("assignmentId", "title").sort({ status: -1, createdAt: -1 }).lean()
    : [];
  return (
    <>
      <PageHeader
        title={student ? "My submissions" : "Evaluation queue"}
        subtitle={student ? "Every solution version and its feedback" : "Review code, context, and previous attempts"}
        action={student ? <Link className="button" href="/assignments">Submit a solution</Link> : undefined}
      />
      {reviews.length > 0 && (
        <div className="panel" style={{ marginBottom: 18 }}>
          <div className="panel-head"><h2>Reviews for you to do</h2><span className="metric-note">{reviews.filter(r => r.status === "PENDING").length} pending</span></div>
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
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Assignment</th>{!student && <th>Student</th>}<th>Language</th><th>Versions</th><th>Status</th><th>Marks</th></tr>
          </thead>
          <tbody>
            {items.length ? items.map(s => (
              <tr key={String(s._id)}>
                <td><Link className="row-link" href={`/submissions/${s._id}`}>{s.assignmentId?.title || "Assignment"}</Link></td>
                {!student && <td>{s.studentId?.name}{s.similarityFlags?.length ? <> <span className="pill amber">similar to {s.similarityFlags.length}</span></> : null}</td>}
                <td>{s.language}</td>
                <td>{s.versions.length}</td>
                <td><span className={`pill ${s.status.includes("CHANGES") || s.status === "REJECTED" ? "amber" : ""}`}>{s.status.toLowerCase().replaceAll("_", " ")}</span></td>
                <td>{s.evaluation?.marks ?? "—"}</td>
              </tr>
            )) : <tr><td colSpan={student ? 5 : 6} className="empty">No submissions here yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
