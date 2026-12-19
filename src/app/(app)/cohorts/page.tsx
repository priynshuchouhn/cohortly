import Link from "next/link";
import { redirect } from "next/navigation";
import { format } from "date-fns";
import { Types } from "mongoose";
import { ArrowRight, BookOpen, CalendarRange, GraduationCap, KeyRound, Layers, UserPlus, Users } from "lucide-react";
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
  const now = new Date().getTime();
  return (
    <>
      <PageHeader title="Cohorts" subtitle={admin ? `${cohorts.length} in your institution` : `${cohorts.length} that you teach`} action={<NewCohort courses={courses} instructors={instructors} admin={admin} />} />
      {cohorts.length === 0 && <div className="panel empty"><h2>No cohorts yet</h2><p>Create one to get a join code for your students.</p></div>}
      {cohorts.length > 0 && (
        <ul className="stat-strip" aria-label="Summary">
          <li><span><Layers aria-hidden="true" /></span><strong>{cohorts.length}</strong>{cohorts.length === 1 ? "cohort" : "cohorts"}</li>
          <li><span><GraduationCap aria-hidden="true" /></span><strong>{cohorts.filter(c => c.status === "ACTIVE").length}</strong>active</li>
          <li><span><Users aria-hidden="true" /></span><strong>{cohorts.reduce((n, c) => n + students(c), 0)}</strong>students in all</li>
          <li><span><UserPlus aria-hidden="true" /></span><strong>{cohorts.reduce((n, c) => n + waiting(c), 0)}</strong>waiting to join</li>
        </ul>
      )}
      <div className="card-grid">
        {cohorts.map(c => {
          const names = (c.instructorIds ?? []).map(i => i.name).filter((n): n is string => Boolean(n));
          const start = c.startDate ? new Date(c.startDate).getTime() : null, end = c.endDate ? new Date(c.endDate).getTime() : null;
          // How far through its dates the cohort is, when it has both.
          const through = start !== null && end !== null && end > start ? Math.max(0, Math.min(100, Math.round(((now - start) / (end - start)) * 100))) : null;
          const asked = waiting(c);
          return (
            <article className={`panel module-card assign-card cohort-card ${c.status === "ACTIVE" ? "active" : "locked"}`} key={String(c._id)}>
              <div className="panel-head">
                <h2><Link href={`/cohorts/${c._id}`}>{c.name}</Link></h2>
                <span className={`pill ${c.status === "ACTIVE" ? "" : "grey"}`}>{c.status.toLowerCase()}</span>
              </div>
              <p className="meta assign-meta">
                <span className="code-chip" title="Join code"><KeyRound aria-hidden="true" />{c.code}</span>
                <span><BookOpen aria-hidden="true" />{courses.find(k => String(k._id) === String(c.courseId))?.name ?? courses[0]?.name}</span>
                <span><Users aria-hidden="true" />{students(c)} {students(c) === 1 ? "student" : "students"}</span>
              </p>
              <div className="cohort-people">
                {names.length ? <><span className="avatar-stack" aria-hidden="true">{names.slice(0, 3).map(n => <i key={n}>{n.trim().charAt(0).toUpperCase()}</i>)}</span><span>{names.join(", ")}</span></> : <span className="muted">No instructor yet</span>}
              </div>
              <div className="progress-row assign-progress">
                <div className="progress-meta"><span><CalendarRange aria-hidden="true" />{date(c.startDate)} – {date(c.endDate)}</span>{through !== null && <strong>{through >= 100 ? "finished" : through <= 0 ? "not started" : `${through}% through`}</strong>}</div>
                {through !== null && <div className="track"><span style={{ width: `${through}%` }} /></div>}
              </div>
              {asked > 0 && <Link className="notice cohort-ask" href={`/cohorts/${c._id}#requests`}><UserPlus aria-hidden="true" />{asked} {asked === 1 ? "student is" : "students are"} waiting to join</Link>}
              <p className="module-open"><Link className="link assign-more" href={`/cohorts/${c._id}`}>Open cohort<ArrowRight aria-hidden="true" /></Link></p>
            </article>
          );
        })}
      </div>
    </>
  );
}
