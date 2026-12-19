import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { ProgressView } from "@/components/progress-view";
import { currentUser } from "@/lib/auth";
import { studentProgress } from "@/lib/engage";

import { PatternTable } from "@/components/patterns";
import { patternStats } from "@/lib/learn";

export const dynamic = "force-dynamic";

export default async function MyProgress() {
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role !== "STUDENT") redirect("/students");
  const data = await studentProgress(me.institutionId, me.id);
  if (!data) redirect("/dashboard");
  return (
    <>
      <PageHeader title="My progress" subtitle={data.student.cohort ?? "Not enrolled in a cohort yet"} />
      <ProgressView data={data} celebrate after={<PatternTable rows={await patternStats(me.institutionId, me.cohortId, me.id)} own />} />
    </>
  );
}
