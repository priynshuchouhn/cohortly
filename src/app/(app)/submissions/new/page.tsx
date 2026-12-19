import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft, ClipboardList, ExternalLink, FileCode2, Gauge, Trophy, TriangleAlert } from "lucide-react";
import { ApiForm } from "@/components/api-form";
import { SolutionFields } from "@/components/solution-fields";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Assignment, Submission } from "@/lib/models";
import { objectId } from "@/lib/validation";

import { submissionWindow } from "@/lib/services";
import { getSettings } from "@/lib/settings";
import { logActivity } from "@/lib/activity";
import { hintState } from "@/lib/learn";
import { HintLadder } from "@/components/hint-ladder";
export const dynamic = "force-dynamic";

export default async function NewSubmission({ searchParams }: { searchParams: Promise<{ assignment?: string; problem?: string }> }) {
  const me = await currentUser();
  if (!me) redirect("/login");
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

  // The first time a student opens a problem is kept, so the time they spent on it can be seen later.
  await logActivity(me, { type: "PROBLEM_OPEN", label: problem.title, link: `/submissions/new?assignment=${assignmentId}&problem=${problemId}`, refId: `${assignmentId}:${problemId}`, once: true });
  const hints = await hintState(me, assignmentId!, problemId!);
  const settings = await getSettings(me.institutionId);
  const window = submissionWindow(assignment, me.id, settings.lateSubmissionDays);
  if (!window.open) redirect(`/assignments/${assignmentId}`);

  return (
    <div className="dash module-page submit-page">
      <header className="module-hero">
        <div className="dash-glow" aria-hidden="true" />
        <div className="module-hero-main">
          <Link className="back-link" href="/assignments"><ChevronLeft aria-hidden="true" />Assignments</Link>
          <div className="module-hero-title">
            <span className="module-num" aria-hidden="true"><FileCode2 /></span>
            <div>
              <span className="session-status">Submit your solution</span>
              <h1>{problem.title ?? "Solution"}</h1>
            </div>
          </div>
          <ul className="dash-chips">
            <li><ClipboardList aria-hidden="true" />{assignment.title}</li>
            {problem.difficulty && <li style={{ textTransform: "capitalize" }}><Gauge aria-hidden="true" />{problem.difficulty.toLowerCase()}</li>}
            <li><Trophy aria-hidden="true" />{problem.points ?? 0} points</li>
            {window.late && <li className="warn"><TriangleAlert aria-hidden="true" />Late</li>}
          </ul>
        </div>
        {problem.url && <div className="dash-actions"><a className="button" href={problem.url} target="_blank" rel="noreferrer">Open the problem<ExternalLink aria-hidden="true" /></a></div>}
      </header>
      <div className="panel submit-panel">
        <div className="panel-head"><h2><span className="head-icon"><FileCode2 aria-hidden="true" /></span>Your solution</h2></div>
        {window.late && <p className="error" style={{ margin: "0 0 16px" }}>The deadline has passed. This will be marked late{settings.latePenaltyPercent ? ` and earn ${settings.latePenaltyPercent}% fewer points` : ""}.</p>}
        {assignment.instructions && <p className="prose" style={{ marginTop: 0, marginBottom: 16 }}>{assignment.instructions}</p>}
        <HintLadder assignmentId={assignmentId!} problemId={problemId!} total={hints.total} revealed={hints.revealed} />
        <ApiForm action="/api/submissions" submitLabel="Submit for review" success="Submitted for review" redirectTo="/submissions">
          <SolutionFields assignmentId={assignmentId!} problemId={problemId!} audioRequired={assignment.audioRequired} kind={problem.kind ?? "CODE"} />
        </ApiForm>
        <p style={{ marginBottom: 0 }}><Link className="link" href="/assignments">Back to assignments</Link></p>
      </div>
    </div>
  );
}
