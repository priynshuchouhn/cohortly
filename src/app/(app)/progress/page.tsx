import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { ProgressView } from "@/components/progress-view";
import { currentUser } from "@/lib/auth";
import { studentProgress } from "@/lib/engage";

export const dynamic = "force-dynamic";

export default async function MyProgress() {
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role !== "STUDENT") redirect("/people");
  const data = await studentProgress(me.institutionId, me.id);
  if (!data) redirect("/dashboard");
  return (
    <>
      <PageHeader title="My progress" subtitle={data.student.cohort ?? "Not enrolled in a cohort yet"} />
      <ProgressView data={data} celebrate />
    </>
  );
}
