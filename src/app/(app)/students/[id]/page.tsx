import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { BookOpenCheck, ChevronLeft, Mail, Users } from "lucide-react";
import { ProgressView } from "@/components/progress-view";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Cohort, User } from "@/lib/models";
import { studentProgress } from "@/lib/engage";
import { cohortInsights } from "@/lib/insights";
import { HabitsPanel, StudentInsightPanel, Timeline } from "@/components/insights";
import { studentTimeline } from "@/lib/activity";
import { peopleScope } from "@/lib/services";
import { PatternTable } from "@/components/patterns";
import { patternStats } from "@/lib/learn";
import { learningPath } from "@/lib/path";
import { ActionButton } from "@/components/action-button";
import { EditPerson, type PersonRow } from "@/components/people-forms";
import { objectId } from "@/lib/validation";

export const dynamic = "force-dynamic";

export default async function StudentProgress({ params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me) redirect("/login");
  const { id } = await params;
  if (!objectId.safeParse(id).success) notFound();
  if (me.role === "STUDENT") redirect(id === me.id ? "/progress" : "/dashboard");
  await connectDb();
  // Instructors only see students in their own cohorts.
  if (!(await User.exists({ $and: [await peopleScope(me), { _id: id, role: "STUDENT" }] }))) notFound();
  const data = await studentProgress(me.institutionId, id);
  if (!data) notFound();
  const person = await User.findById(id).select("cohortId").lean();
  const account = me.role === "ADMIN" ? await User.findById(id).select("name email role status leetcodeUsername enrollmentDate cohortId").populate("cohortId", "name").lean() as PersonRow | null : null;
  const cohorts: { _id: unknown; name: string }[] = me.role === "ADMIN" ? await Cohort.find({ institutionId: me.institutionId }).select("name").sort({ startDate: -1 }).lean() : [];
  const insights = person?.cohortId ? await cohortInsights(me.institutionId, String(person.cohortId)) : null;
  const insight = insights?.students.find(s => s.id === id);
  const path = await learningPath({ id, institutionId: me.institutionId });
  return (
    <div className="module-page session-page student-page">
      <header className={`module-hero${data.student.status === "ACTIVE" ? "" : " cancelled"}`}>
        <div className="dash-glow" aria-hidden="true" />
        <div className="module-hero-main">
          <Link className="back-link" href="/students"><ChevronLeft aria-hidden="true" />Students</Link>
          <div className="module-hero-title">
            <span className="module-num hero-avatar" aria-hidden="true">{data.student.name.trim().charAt(0).toUpperCase()}</span>
            <div>
              <span className="session-status">{data.student.status === "ACTIVE" ? "Active student" : "Deactivated"}</span>
              <h1>{data.student.name}</h1>
            </div>
          </div>
          <ul className="dash-chips">
            <li><Users aria-hidden="true" />{data.student.cohort ?? "No cohort"}</li>
            <li><Mail aria-hidden="true" />{data.student.email}</li>
          </ul>
        </div>
        {path.total > 0 && (
          <div className="module-hero-side" role="status">
            <div className="ring" style={{ "--p": path.percent } as React.CSSProperties} aria-hidden="true"><span>{path.percent}%</span></div>
            <div><strong>{path.done} of {path.total} done</strong><span>Course material ticked off</span></div>
          </div>
        )}
        {me.role === "ADMIN" && (
          <div className="dash-actions">
            {account && <EditPerson person={account} cohorts={cohorts} />}
            <ActionButton action={`/api/people/${id}`} method="DELETE" label="Delete student" className="button danger" redirectTo="/students" success="Student deleted"
              confirm={`Delete ${data.student.name} for good?\n\nThis removes their account, submissions, attendance, quiz attempts, notes and everything else they did. This cannot be undone.\n\nTo only stop them signing in, deactivate the account instead.`} />
          </div>
        )}
      </header>
      {insight && insights && <StudentInsightPanel student={insight} criteria={insights.criteria} cohort={insights.cohortRubric} />}
      {insight && <HabitsPanel student={insight} />}
      <Timeline events={await studentTimeline(me.institutionId, id)} />
      {path.total > 0 && (
        <section className="panel material-panel" style={{ marginBottom: 16 }} aria-labelledby="material-title">
          <div className="panel-head"><h2 id="material-title"><span className="head-icon"><BookOpenCheck aria-hidden="true" /></span>Course material</h2><strong>{path.percent}% · {path.done} of {path.total} done</strong></div>
          <p className="prose" style={{ marginTop: 0 }}>Notes, videos and practice questions the student ticked as done. They mark these themselves, so read it as effort, not as proof.</p>
          <div className="material-rows">
            {path.modules.filter(m => m.total > 0).map(m => (
              <div className="progress-row" key={m.id}>
                <div className="progress-meta"><span><b className="mod-n">{m.order}</b>{m.name}</span><strong>{m.done}/{m.total}</strong></div>
                <div className="track learn"><span style={{ width: `${(m.done / m.total) * 100}%` }} /></div>
              </div>
            ))}
          </div>
        </section>
      )}
      <PatternTable rows={await patternStats(me.institutionId, person?.cohortId, id)} />
      <ProgressView data={data} />
    </div>
  );
}
