import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { ApiForm } from "@/components/api-form";
import { SolutionFields } from "@/components/solution-fields";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Assignment, Submission } from "@/lib/models";
import { objectId } from "@/lib/validation";

export const dynamic = "force-dynamic";

export default async function NewSubmission({ searchParams }: { searchParams: Promise<{ assignment?: string; problem?: string }> }) {
  const me = (await currentUser())!;
  if (me.role !== "STUDENT") redirect("/submissions");
  const { assignment: assignmentId, problem: problemId } = await searchParams;
  if (!objectId.safeParse(assignmentId).success || !objectId.safeParse(problemId).success || !me.cohortId) notFound();
  await connectDb();
  const assignment = await Assignment.findOne({ _id: assignmentId, institutionId: me.institutionId, cohortId: me.cohortId }).lean();
  const problem = assignment?.problems?.find((p: { _id: unknown }) => String(p._id) === problemId);
  if (!assignment || !problem) notFound();
  // One submission per problem; later attempts are added to it as new versions.
  const existing = await Submission.exists({ assignmentId, problemId, studentId: me.id });
  if (existing) redirect(`/submissions/${existing._id}`);

  return (
    <>
      <PageHeader title={problem.title ?? "Submit solution"} subtitle={`${assignment.title} · ${problem.difficulty?.toLowerCase() ?? ""} · ${problem.points ?? 0} points`} />
      <div className="panel" style={{ maxWidth: 820 }}>
        {assignment.instructions && <p className="prose" style={{ marginTop: 0, marginBottom: 16 }}>{assignment.instructions}</p>}
        {problem.url && <p style={{ marginTop: 0 }}><a className="link" href={problem.url} target="_blank" rel="noreferrer">Open the problem statement</a></p>}
        <ApiForm action="/api/submissions" submitLabel="Submit for review" success="Solution submitted for review" redirectTo="/submissions">
          <SolutionFields assignmentId={assignmentId!} problemId={problemId!} audioRequired={assignment.audioRequired} />
        </ApiForm>
        <p style={{ marginBottom: 0 }}><Link className="link" href="/assignments">Back to assignments</Link></p>
      </div>
    </>
  );
}
