import Link from "next/link";
import { redirect } from "next/navigation";
import { format } from "date-fns";
import { Types } from "mongoose";
import { PageHeader } from "@/components/page-header";
import { NewCohort, type CohortRow } from "@/components/people-forms";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { listCourses } from "@/lib/courses";
import { listJoinRequests } from "@/lib/join";
import { Cohort, User } from "@/lib/models";
import { staffCohortIds, withAccountInstructors } from "@/lib/services";

export const dynamic = "force-dynamic";
const date = (d?: Date) => (d ? format(new Date(d), "d MMM yyyy") : "—");

export default async function Cohorts() {
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role === "STUDENT") redirect("/dashboard");
  const admin = me.role === "ADMIN";
  await connectDb();
  const mine = await staffCohortIds(me);
  const query: Record<string, unknown> = { institutionId: me.institutionId };
  if (mine) query._id = { $in: mine };
  const [cohorts, courses, instructors, counts, requests] = await Promise.all([
    Cohort.find(query).populate("instructorIds", "name").sort({ startDate: -1 }).lean() as Promise<CohortRow[]>,
    listCourses(me.institutionId),
    admin ? User.find({ institutionId: me.institutionId, role: "INSTRUCTOR" }).select("name").sort({ name: 1 }).lean() : [],
    User.aggregate([{ $match: { institutionId: new Types.ObjectId(me.institutionId), role: "STUDENT" } }, { $group: { _id: "$cohortId", n: { $sum: 1 } } }]) as Promise<{ _id: unknown; n: number }[]>,
    listJoinRequests(me) as Promise<{ cohortId?: { _id: unknown } }[]>,
  ]);
  await withAccountInstructors(me.institutionId, cohorts);
  const students = (c: CohortRow) => counts.find(x => String(x._id) === String(c._id))?.n ?? 0;
  const waiting = (c: CohortRow) => requests.filter(r => String(r.cohortId?._id) === String(c._id)).length;
  return (
    <>
      <PageHeader title="Cohorts" subtitle={admin ? `${cohorts.length} in your institution` : `${cohorts.length} that you teach`} action={<NewCohort courses={courses} instructors={instructors} admin={admin} />} />
      <div className="table-wrap">
        <table>
          <thead><tr><th>Cohort</th><th>Course</th><th>Dates</th><th>Instructors</th><th>Students</th><th>Join requests</th><th>Status</th></tr></thead>
          <tbody>
            {cohorts.map(c => (
              <tr key={String(c._id)}>
                <td><strong><Link className="row-link" href={`/cohorts/${c._id}`}>{c.name}</Link></strong><br /><span className="metric-note">{c.code}</span></td>
                <td className="roomy">{courses.find(k => String(k._id) === String(c.courseId))?.name ?? courses[0]?.name}</td>
                <td className="nowrap">{date(c.startDate)} – {date(c.endDate)}</td>
                <td className="nowrap">{(c.instructorIds ?? []).map(i => i.name).filter(Boolean).join(", ") || "—"}</td>
                <td>{students(c)}</td>
                <td>{waiting(c) ? <Link className="pill amber" href={`/cohorts/${c._id}#requests`}>{waiting(c)} waiting</Link> : "—"}</td>
                <td><span className={`pill ${c.status === "ACTIVE" ? "" : "grey"}`}>{c.status.toLowerCase()}</span></td>
              </tr>
            ))}
            {cohorts.length === 0 && <tr><td colSpan={7} className="empty">No cohorts yet. Create one to get a join code for your students.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
