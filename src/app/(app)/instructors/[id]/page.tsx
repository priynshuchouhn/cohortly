import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { format } from "date-fns";
import { PageHeader } from "@/components/page-header";
import { ActionButton } from "@/components/action-button";
import { EditPerson, type PersonRow } from "@/components/people-forms";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Cohort, Session, Submission, User } from "@/lib/models";
import { objectId } from "@/lib/validation";

export const dynamic = "force-dynamic";

export default async function InstructorDetail({ params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role !== "ADMIN") redirect("/dashboard");
  const { id } = await params;
  if (!objectId.safeParse(id).success) notFound();
  await connectDb();
  const person = await User.findOne({ _id: id, institutionId: me.institutionId, role: "INSTRUCTOR" }).select("-passwordHash").populate("cohortId", "name").lean() as (PersonRow & { createdAt?: Date; bio?: string }) | null;
  if (!person) notFound();
  const scope = { institutionId: me.institutionId };
  const [cohorts, all, sessions, upcoming, reviews, next] = await Promise.all([
    Cohort.find({ ...scope, $or: [{ instructorIds: id }, ...(person.cohortId ? [{ _id: person.cohortId._id }] : [])] }).select("name code status").sort({ startDate: -1 }).lean() as Promise<{ _id: unknown; name: string; code: string; status: string }[]>,
    Cohort.find(scope).select("name").sort({ startDate: -1 }).lean() as Promise<{ _id: unknown; name: string }[]>,
    Session.countDocuments({ ...scope, instructorId: id }),
    Session.countDocuments({ ...scope, instructorId: id, startsAt: { $gt: new Date() } }),
    Submission.countDocuments({ ...scope, "evaluation.evaluatorId": id }),
    Session.find({ ...scope, instructorId: id, startsAt: { $gt: new Date() } }).select("title startsAt").populate("cohortId", "name").sort({ startsAt: 1 }).limit(5).lean() as Promise<{ _id: unknown; title: string; startsAt: Date; cohortId?: { name?: string } }[]>,
  ]);
  return (
    <>
      <PageHeader
        back={{ href: "/instructors", label: "Instructors" }}
        title={person.name}
        subtitle={`${person.email}${person.status === "ACTIVE" ? "" : " · deactivated"}${person.createdAt ? ` · added ${format(new Date(person.createdAt), "d MMM yyyy")}` : ""}`}
        action={
          <>
            <EditPerson person={person} cohorts={all} />
            <ActionButton action={`/api/people/${id}`} method="DELETE" label="Delete instructor" className="button danger" redirectTo="/instructors" success="Instructor deleted"
              confirm={`Delete ${person.name} for good?\n\nThey are removed from ${cohorts.length} ${cohorts.length === 1 ? "cohort" : "cohorts"}. Their ${sessions} sessions go to a co-instructor of the same cohort, or to you. Their feedback, announcements, quizzes and answers stay, under your name.\n\nThis cannot be undone. To only stop them signing in, deactivate the account instead.`} />
          </>
        }
      />
      <section className="grid metrics">
        <div className="metric"><span className="metric-label">Cohorts</span><strong className="metric-value">{cohorts.length}</strong><span className="metric-note">Teaching</span></div>
        <div className="metric"><span className="metric-label">Sessions</span><strong className="metric-value">{sessions}</strong><span className="metric-note">{upcoming} upcoming</span></div>
        <div className="metric"><span className="metric-label">Reviews given</span><strong className="metric-value">{reviews}</strong><span className="metric-note">Submissions with their feedback</span></div>
        <div className="metric"><span className="metric-label">Account</span><strong className="metric-value" style={{ textTransform: "capitalize" }}>{person.status.toLowerCase()}</strong><span className="metric-note">Instructor</span></div>
      </section>
      <div className="detail-pair">
        <section className="panel">
          <div className="panel-head"><h2>Cohorts</h2></div>
          {cohorts.length ? (
            <ul className="plain-list">
              {cohorts.map(c => <li key={String(c._id)}><strong><Link className="row-link" href={`/cohorts/${c._id}`}>{c.name}</Link></strong><span className="metric-note">{c.code} · {c.status.toLowerCase()}</span></li>)}
            </ul>
          ) : <p className="prose" style={{ marginTop: 0 }}>Not teaching a cohort yet. Add them from a cohort&apos;s Edit dialog.</p>}
        </section>
        <section className="panel">
          <div className="panel-head"><h2>Upcoming sessions</h2></div>
          {next.length ? (
            <ul className="plain-list">
              {next.map(s => <li key={String(s._id)}><strong><Link className="row-link" href={`/sessions/${s._id}`}>{s.title}</Link></strong><span className="metric-note">{format(new Date(s.startsAt), "EEE d MMM, HH:mm")}{s.cohortId?.name ? ` · ${s.cohortId.name}` : ""}</span></li>)}
            </ul>
          ) : <p className="prose" style={{ marginTop: 0 }}>Nothing scheduled.</p>}
        </section>
      </div>
    </>
  );
}
