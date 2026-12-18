import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { ProgressView } from "@/components/progress-view";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { User } from "@/lib/models";
import { studentProgress } from "@/lib/engage";
import { cohortInsights } from "@/lib/insights";
import { HabitsPanel, StudentInsightPanel, Timeline } from "@/components/insights";
import { studentTimeline } from "@/lib/activity";
import { peopleScope } from "@/lib/services";
import { PatternTable } from "@/components/patterns";
import { patternStats } from "@/lib/learn";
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
  const insights = person?.cohortId ? await cohortInsights(me.institutionId, String(person.cohortId)) : null;
  const insight = insights?.students.find(s => s.id === id);
  return (
    <>
      <PageHeader
        title={data.student.name}
        subtitle={`${data.student.cohort ?? "No cohort"} · ${data.student.email}${data.student.status === "ACTIVE" ? "" : " · deactivated"}`}
        back={{ href: "/people", label: "People" }}
      />
      {insight && insights && <StudentInsightPanel student={insight} criteria={insights.criteria} cohort={insights.cohortRubric} />}
      {insight && <HabitsPanel student={insight} />}
      <Timeline events={await studentTimeline(me.institutionId, id)} />
      <PatternTable rows={await patternStats(me.institutionId, person?.cohortId, id)} />
      <ProgressView data={data} />
    </>
  );
}
