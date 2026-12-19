import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { format } from "date-fns";
import { PageHeader } from "@/components/page-header";
import { ActionButton } from "@/components/action-button";
import { CohortSwitches } from "@/components/cohort-switches";
import { JoinRequests } from "@/components/join-requests";
import { EditCohort, type CohortRow, type PersonRow } from "@/components/people-forms";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { listCourses } from "@/lib/courses";
import { listJoinRequests, showCode } from "@/lib/join";
import { Cohort, User } from "@/lib/models";
import { cohortContents } from "@/lib/remove";
import { staffCohortIds, withAccountInstructors } from "@/lib/services";
import { objectId } from "@/lib/validation";

export const dynamic = "force-dynamic";
const date = (d?: Date) => (d ? format(new Date(d), "d MMM yyyy") : "—");

export default async function CohortDetail({ params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role === "STUDENT") redirect("/dashboard");
  const { id } = await params;
  if (!objectId.safeParse(id).success) notFound();
  const admin = me.role === "ADMIN";
  await connectDb();
  const mine = await staffCohortIds(me);
  if (mine && !mine.includes(id)) notFound();
  const cohort = await Cohort.findOne({ _id: id, institutionId: me.institutionId }).populate("instructorIds", "name email").lean() as (Omit<CohortRow, "instructorIds"> & { instructorIds?: { _id: unknown; name?: string; email?: string }[] }) | null;
  if (!cohort) notFound();
  await withAccountInstructors(me.institutionId, [cohort]);
  const flags = cohort as { messagesOff?: boolean; officeHoursOff?: boolean };
  const [courses, instructors, students, contents, requests] = await Promise.all([
    listCourses(me.institutionId),
    admin ? User.find({ institutionId: me.institutionId, role: "INSTRUCTOR" }).select("name").sort({ name: 1 }).lean() : [],
    User.find({ institutionId: me.institutionId, cohortId: id, role: "STUDENT" }).select("name email status enrollmentDate").sort({ name: 1 }).lean() as Promise<PersonRow[]>,
    cohortContents(me.institutionId, id),
    listJoinRequests(me) as Promise<{ _id: unknown; createdAt: Date; cohortId?: { _id: unknown; name?: string }; userId?: { name?: string; email?: string } }[]>,
  ]);
  const waiting = requests.filter(r => String(r.cohortId?._id) === id).map(r => ({ id: String(r._id), name: r.userId?.name ?? "—", email: r.userId?.email ?? "", cohort: cohort.name, asked: format(new Date(r.createdAt), "d MMM, HH:mm") }));
  const course = courses.find(k => String(k._id) === String(cohort.courseId)) ?? courses[0];
  const codeAction = `/api/cohorts/${id}/join-code`;
  return (
    <>
      <PageHeader
        back={{ href: "/cohorts", label: "Cohorts" }}
        title={cohort.name}
        subtitle={`${cohort.code} · ${course?.name ?? ""} · ${date(cohort.startDate)} – ${date(cohort.endDate)}`}
        action={
          <>
            <Link className="button secondary" href={`/analytics?cohort=${id}`}>Analytics</Link>
            <EditCohort cohort={cohort} courses={courses} instructors={instructors} admin={admin} />
            {admin && <ActionButton action={`/api/cohorts/${id}`} method="DELETE" label="Delete cohort" className="button danger" redirectTo="/cohorts" success="Cohort deleted"
              confirm={`Delete ${cohort.name} for good?\n\nThis removes its ${contents.sessions} sessions, ${contents.assignments} assignments, ${contents.submissions} submissions, ${contents.quizzes} quizzes, attendance and discussions.\n\nIts ${contents.students} students keep their accounts but will need to join another cohort. This cannot be undone.`} />}
          </>
        }
      />
      <section className="grid metrics">
        <div className="metric"><span className="metric-label">Students</span><strong className="metric-value">{contents.students}</strong><span className="metric-note">{waiting.length ? `${waiting.length} waiting to join` : "No one waiting"}</span></div>
        <div className="metric"><span className="metric-label">Sessions</span><strong className="metric-value">{contents.sessions}</strong><span className="metric-note"><Link className="link" href="/calendar">Open calendar</Link></span></div>
        <div className="metric"><span className="metric-label">Assignments</span><strong className="metric-value">{contents.assignments}</strong><span className="metric-note">{contents.submissions} submissions</span></div>
        <div className="metric"><span className="metric-label">Status</span><strong className="metric-value" style={{ textTransform: "capitalize" }}>{cohort.status.toLowerCase()}</strong><span className="metric-note">{contents.quizzes} quizzes</span></div>
      </section>
      <div className="stack">
        <div className="detail-pair">
          <section className="panel">
            <div className="panel-head"><h2>Join code</h2>{cohort.joinCode && cohort.joinOpen === false && <span className="pill grey">closed</span>}</div>
            {cohort.joinCode ? (
              <>
                <p className="big-code"><code>{showCode(cohort.joinCode)}</code></p>
                <p className="prose" style={{ marginTop: 0 }}>Students create an account, enter this code, and wait here for your approval.</p>
                <div className="actions">
                  <ActionButton action={codeAction} body={{ action: "ROTATE" }} label="New code" confirm={`Replace the join code for ${cohort.name}? The current code stops working straight away.`} success="New join code created" />
                  <ActionButton action={codeAction} body={{ action: cohort.joinOpen === false ? "OPEN" : "CLOSE" }} label={cohort.joinOpen === false ? "Open joining" : "Close joining"} success={cohort.joinOpen === false ? "Students can join again" : "Joining closed"} />
                </div>
              </>
            ) : (
              <>
                <p className="prose" style={{ marginTop: 0 }}>This cohort has no join code yet.</p>
                <div><ActionButton action={codeAction} body={{ action: "ROTATE" }} label="Create join code" className="button" success="Join code created" /></div>
              </>
            )}
          </section>
          <section className="panel">
            <div className="panel-head"><h2>Instructors</h2></div>
            {(cohort.instructorIds ?? []).length ? (
              <ul className="plain-list">
                {cohort.instructorIds!.map(i => <li key={String(i._id)}><strong>{admin ? <Link className="row-link" href={`/instructors/${i._id}`}>{i.name}</Link> : i.name}</strong><span className="metric-note">{i.email}</span></li>)}
              </ul>
            ) : <p className="prose" style={{ marginTop: 0 }}>No instructor yet.{admin ? " Use Edit to add one." : ""}</p>}
          </section>
        </div>
        <section className="panel" aria-labelledby="cohort-switches">
          <div className="panel-head"><h2 id="cohort-switches">What students can use</h2></div>
          <CohortSwitches cohortId={id} messagesOff={Boolean(flags?.messagesOff)} officeHoursOff={Boolean(flags?.officeHoursOff)} />
        </section>
        {waiting.length > 0 && <div id="requests"><JoinRequests requests={waiting} /></div>}
        <section>
          <h2 className="section-title">Students</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Name</th><th>Email</th><th>Joined</th><th>Account</th></tr></thead>
              <tbody>
                {students.map(s => (
                  <tr key={String(s._id)}>
                    <td><strong><Link className="row-link" href={`/students/${s._id}`}>{s.name}</Link></strong></td>
                    <td>{s.email}</td>
                    <td>{date(s.enrollmentDate)}</td>
                    <td><span className={`pill ${s.status === "ACTIVE" ? "" : "grey"}`}>{s.status.toLowerCase()}</span></td>
                  </tr>
                ))}
                {students.length === 0 && <tr><td colSpan={4} className="empty">No students yet. Share the join code to let them in.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
