import { redirect } from "next/navigation";
import { didNotLand, feedbackTotals, type FeedbackTotals } from "@/lib/session-feedback";
import Link from "next/link";
import { format, isSameDay } from "date-fns";
import { CalendarCheck, CalendarClock, CalendarDays, CalendarPlus, CalendarX, Clock, History, MapPin, User as UserIcon, Users } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Modal } from "@/components/modal";
import { ApiForm } from "@/components/api-form";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Cohort, Module, Session, User } from "@/lib/models";
import { attendanceState, sessionScope, staffCohortIds } from "@/lib/services";

import { RepeatFields } from "@/components/repeat-fields";
import { getSettings } from "@/lib/settings";
export const dynamic = "force-dynamic";

type Row = { _id: unknown; title: string; startsAt: Date; endsAt: Date; location?: string; status: string; cohortId?: { name?: string }; instructorId?: { _id: unknown; name?: string } };
type Option = { _id: unknown; name: string };

export default async function Calendar() {
  const me = await currentUser();
  if (!me) redirect("/login");
  const staff = me.role !== "STUDENT";
  await connectDb();
  const institution = { institutionId: me.institutionId };
  const cohortIds = staff ? await staffCohortIds(me) : [];
  const [sessions, cohorts, instructors, modules] = await Promise.all([
    Session.find(sessionScope(me)).populate("cohortId", "name").populate("instructorId", "name").sort({ startsAt: 1 }).lean() as Promise<Row[]>,
    (staff ? Cohort.find(cohortIds ? { ...institution, _id: { $in: cohortIds } } : institution).select("name").sort({ name: 1 }).lean() : []) as Promise<Option[]>,
    (me.role === "ADMIN" ? User.find({ ...institution, role: "INSTRUCTOR", status: "ACTIVE" }).select("name").sort({ name: 1 }).lean() : []) as Promise<Option[]>,
    (staff ? Module.find(institution).select("name").sort({ order: 1 }).lean() : []) as Promise<Option[]>,
  ]);

  const settings = await getSettings(me.institutionId);

  const landed = staff ? await feedbackTotals(sessions.map((x: { _id: unknown }) => x._id)) : new Map<string, FeedbackTotals>();
  const now = new Date();
  const upcoming = sessions.filter(x => new Date(x.endsAt) >= now);
  // Sessions that are over, most recent first.
  const past = sessions.filter(x => new Date(x.endsAt) < now).reverse();
  const card = (s: Row) => {
    const state = attendanceState(s, undefined, settings);
    const open = s.status === "SCHEDULED" && (state === "ON_TIME" || state === "LATE");
    const mine = me.role === "ADMIN" || String(s.instructorId?._id) === me.id;
    const today = isSameDay(new Date(s.startsAt), now);
    const totals = staff ? landed.get(String(s._id)) : undefined;
    return (
      <article className={`session agenda-card${s.status === "CANCELLED" ? " cancelled" : open ? " live" : today ? " today" : ""}`} key={String(s._id)}>
        <div className="date-tile"><strong>{format(new Date(s.startsAt), "dd")}</strong><span>{format(new Date(s.startsAt), "MMM")}</span></div>
        <div>
          <h3><Link className="row-link" href={`/sessions/${s._id}`}>{s.title}</Link>{today && s.status !== "CANCELLED" && !open && <b className="staff-tag">today</b>}</h3>
          <p className="agenda-meta">
            <span><Clock aria-hidden="true" />{format(new Date(s.startsAt), "EEEE, h:mm a")}–{format(new Date(s.endsAt), "h:mm a")}</span>
            <span><MapPin aria-hidden="true" />{s.location || "Online"}</span>
            {s.cohortId?.name && <span><Users aria-hidden="true" />{s.cohortId.name}</span>}
            {s.instructorId?.name && <span><UserIcon aria-hidden="true" />{s.instructorId.name}</span>}
          </p>
          {totals && <p className="landed">{didNotLand(totals) && <span className="pill amber">Did not land</span>}Feedback: {totals.clear} clear, {totals.partly} partly, {totals.lost} lost</p>}
        </div>
        {staff && mine && open ? (
          <Link className="button" href={`/attendance/${s._id}`}>Take attendance</Link>
        ) : staff && mine && state === "CLOSED" ? (
          <Link className="button secondary" href={`/attendance/${s._id}`}>Attendance</Link>
        ) : (
          <span className={`pill ${s.status === "CANCELLED" ? "amber" : open ? "blue" : state === "CLOSED" ? "grey" : ""}`}>{open ? "in progress" : state === "CLOSED" && s.status === "SCHEDULED" ? "ended" : s.status.toLowerCase()}</span>
        )}
      </article>
    );
  };
  return (
    <>
      <PageHeader
        title="Sessions"
        subtitle={staff ? "Classes you run. Open one to take attendance or share resources." : "Your classes, with what to prepare for each"}
        action={staff ? (
          <Modal label="Schedule session" title="Schedule session">
            {cohorts.length === 0 ? (
              <p className="prose" style={{ marginTop: 0 }}>{me.role === "ADMIN" ? "Create a cohort on the People page first." : "You are not assigned to a cohort yet. Ask an administrator to add you to one."}</p>
            ) : (
              <ApiForm action="/api/sessions" submitLabel="Schedule session" success="Schedule saved">
                <label className="field"><span>Title<b className="req" aria-hidden="true">*</b></span><input name="title" minLength={3} required /></label>
                <div className="form-row">
                  <label className="field"><span>Cohort<b className="req" aria-hidden="true">*</b></span><select name="cohortId" required>{cohorts.map(c => <option key={String(c._id)} value={String(c._id)}>{c.name}</option>)}</select>
                  </label>
                  {me.role === "ADMIN" ? (
                    <label className="field"><span>Instructor<b className="req" aria-hidden="true">*</b></span><select name="instructorId" required>{instructors.map(i => <option key={String(i._id)} value={String(i._id)}>{i.name}</option>)}</select>
                    </label>
                  ) : (
                    <input type="hidden" name="instructorId" value={me.id} />
                  )}
                </div>
                <div className="form-row">
                  <label className="field"><span>Starts<b className="req" aria-hidden="true">*</b></span><input name="startsAt" type="datetime-local" required /></label>
                  <label className="field"><span>Ends<b className="req" aria-hidden="true">*</b></span><input name="endsAt" type="datetime-local" required /></label>
                </div>
                <div className="form-row">
                  <label className="field">Module 
                    <select name="moduleId" defaultValue=""><option value="">None</option>{modules.map(m => <option key={String(m._id)} value={String(m._id)}>{m.name}</option>)}</select>
                  </label>
                  <label className="field">Location <input name="location" placeholder="Lab 3, or leave blank for online" /></label>
                </div>
                <label className="field">Preparation <textarea name="preparation" rows={2} /></label>
                <RepeatFields />
              </ApiForm>
            )}
          </Modal>
        ) : undefined}
      />
      {sessions.length === 0 && <div className="panel empty"><h2>No sessions yet</h2><p>{staff ? "Use Schedule session to add a class, or a whole weekly series at once." : "Your instructor has not scheduled any classes yet."}</p></div>}
      {sessions.length > 0 && (
        <ul className="stat-strip" aria-label="Summary">
          <li><span><CalendarClock aria-hidden="true" /></span><strong>{upcoming.length}</strong>upcoming</li>
          <li><span><CalendarCheck aria-hidden="true" /></span><strong>{sessions.filter(x => x.status !== "CANCELLED" && isSameDay(new Date(x.startsAt), now)).length}</strong>today</li>
          <li><span><History aria-hidden="true" /></span><strong>{past.length}</strong>already held</li>
          <li><span><CalendarX aria-hidden="true" /></span><strong>{sessions.filter(x => x.status === "CANCELLED").length}</strong>cancelled</li>
        </ul>
      )}
      {sessions.length > 0 && <p className="agenda-link"><Link className="link compare-link" href="/settings"><CalendarPlus aria-hidden="true" />Add to your calendar app</Link></p>}
      {upcoming.length > 0 && <><h2 className="section-title doubt-section"><CalendarDays aria-hidden="true" />Upcoming<b className="count">{upcoming.length}</b></h2><div className="agenda">{upcoming.map(card)}</div></>}
      {past.length > 0 && <><h2 className="section-title doubt-section"><History aria-hidden="true" />Earlier<b className="count">{past.length}</b></h2><div className="agenda past">{past.map(card)}</div></>}
    </>
  );
}
