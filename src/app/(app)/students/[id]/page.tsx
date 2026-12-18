import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { ProgressView } from "@/components/progress-view";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { User } from "@/lib/models";
import { studentProgress } from "@/lib/engage";
import { peopleScope } from "@/lib/services";
import { objectId } from "@/lib/validation";

export const dynamic = "force-dynamic";

export default async function StudentProgress({ params }: { params: Promise<{ id: string }> }) {
  const me = (await currentUser())!;
  const { id } = await params;
  if (!objectId.safeParse(id).success) notFound();
  if (me.role === "STUDENT") redirect(id === me.id ? "/progress" : "/dashboard");
  await connectDb();
  // Instructors only see students in their own cohorts.
  if (!(await User.exists({ $and: [await peopleScope(me), { _id: id, role: "STUDENT" }] }))) notFound();
  const data = await studentProgress(me.institutionId, id);
  if (!data) notFound();
  return (
    <>
      <PageHeader
        title={data.student.name}
        subtitle={`${data.student.cohort ?? "No cohort"} · ${data.student.email}${data.student.status === "ACTIVE" ? "" : " · deactivated"}`}
        back={{ href: "/people", label: "People" }}
      />
      <ProgressView data={data} />
    </>
  );
}
