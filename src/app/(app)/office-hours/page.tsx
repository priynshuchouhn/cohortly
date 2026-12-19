import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Modal } from "@/components/modal";
import { ApiForm } from "@/components/api-form";
import { ActionButton } from "@/components/action-button";
import { LocalTime } from "@/components/date-time-input";
import { currentUser } from "@/lib/auth";
import { listSlots, type Slot } from "@/lib/office";
import { switchesFor } from "@/lib/cohort-switches";
import { connectDb } from "@/lib/db";
import { User } from "@/lib/models";
import { CalendarCheck, CalendarClock, CalendarPlus, Clock, MessageSquareText, Timer, Video } from "lucide-react";

export const dynamic = "force-dynamic";

const Req = () => <b className="req" aria-hidden="true">*</b>;

/** A room or other place typed on the slot. A link is shown as the Join button instead. */
const place = (s: Slot) => (s.location && !/^https?:\/\//i.test(s.location) ? s.location : null);

export default async function OfficeHoursPage() {
  const me = await currentUser();
  if (!me) redirect("/login");
  const student = me.role === "STUDENT";
  const slots = await listSlots(me);
  const closed = !(await switchesFor(me)).office;
  await connectDb();
  const room = student ? null : ((await User.findById(me.id).select("meetLink").lean()) as { meetLink?: string } | null)?.meetLink || null;
  const booked = slots.filter(s => (student ? s.mine : s.studentId));
  const free = slots.filter(s => !s.studentId);
  const bookedWith = new Set(booked.map(s => s.instructorId));

  return (
    <>
      <PageHeader title="Office hours" subtitle={student ? "Book a one-to-one slot with your instructor." : "Open one-to-one slots for your students to book."}
        action={!student && (
          <Modal label="Open slots" title="Open office hours">
            <ApiForm action="/api/office-hours" submitLabel="Open slots" success="Slots opened">
              <label className="field"><span>First slot starts<Req /></span><input name="startsAt" type="datetime-local" required /></label>
              <div className="form-row">
                <label className="field"><span>Minutes each<Req /></span><select name="minutes" data-number defaultValue="20">{[10, 15, 20, 30, 45, 60].map(m => <option key={m} value={m}>{m} minutes</option>)}</select></label>
                <label className="field"><span>How many, back to back<Req /></span><select name="count" data-number defaultValue="3">{Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}</select></label>
              </div>
              <label className="field">Where<span className="optional">{room ? "Leave empty to use the meeting link from your profile, or type a room." : "Type a room or paste a meeting link."}</span><input name="location" maxLength={300} placeholder={room ? "Uses your meeting link" : "Meeting link or room"} /></label>
              {!room && <p className="metric-note" style={{ margin: 0 }}>Tip: save your Google Meet link once in <Link className="link" href="/profile">your profile</Link> and every slot gets a Join button.</p>}
            </ApiForm>
          </Modal>
        )} />

      <ul className="stat-strip" aria-label="Summary">
        <li><span><CalendarCheck aria-hidden="true" /></span><strong>{booked.length}</strong>{student ? (booked.length === 1 ? "slot booked by you" : "slots booked by you") : (booked.length === 1 ? "slot booked" : "slots booked")}</li>
        <li><span><CalendarPlus aria-hidden="true" /></span><strong>{free.length}</strong>{free.length === 1 ? "free slot" : "free slots"}</li>
        <li><span><Timer aria-hidden="true" /></span><strong>{booked.reduce((n, s) => n + s.minutes, 0)}</strong>minutes booked</li>
        <li><span><Video aria-hidden="true" /></span><strong>{booked.filter(s => s.join).length}</strong>with a meeting link</li>
      </ul>
      <div className="detail-pair wide-pair office">
      <section className="panel" aria-labelledby="oh-booked">
        <div className="panel-head"><h2 id="oh-booked"><span className="head-icon"><CalendarCheck aria-hidden="true" /></span>{student ? "Your bookings" : "Booked"}{booked.length > 0 && <b className="count">{booked.length}</b>}</h2></div>
        {booked.length === 0
          ? <p className="metric-note slot-none"><CalendarCheck aria-hidden="true" />{student ? "You have no slot booked." : "No slot is booked yet."}</p>
          : <ul className="slot-list">{booked.map(s => (
              <li key={s.id} className="booked">
                <span className="slot-icon" aria-hidden="true"><CalendarCheck /></span>
                <div><strong><LocalTime value={s.startsAt} /></strong><span>{s.minutes} minutes · {student ? `with ${s.instructor}` : <Link className="link" href={`/students/${s.studentId}`}>{s.student}</Link>}{!student && me.role === "ADMIN" ? ` · ${s.instructor}` : ""}{place(s) ? ` · ${place(s)}` : ""}{!s.join && !place(s) ? " · no meeting link yet" : ""}</span>{s.topic && <span className="slot-topic"><MessageSquareText aria-hidden="true" />{s.topic}</span>}</div>
                <div className="slot-actions">
                {s.join && <a className="button small" href={s.join} target="_blank" rel="noopener noreferrer"><Video size={16} aria-hidden="true" /> Join<span className="sr-only"> the call (opens in a new tab)</span></a>}
                <ActionButton action={`/api/office-hours/${s.id}`} method="DELETE" label={student ? "Cancel booking" : "Cancel slot"} confirm={student ? "Cancel this booking? The slot goes back to your classmates." : `Cancel this slot? ${s.student} will be told.`} success="Cancelled" className="button secondary small" />
                </div>
              </li>
            ))}</ul>}
      </section>

      <section className="panel" aria-labelledby="oh-free">
        <div className="panel-head"><h2 id="oh-free"><span className="head-icon"><CalendarClock aria-hidden="true" /></span>{student ? "Free slots" : "Open and not booked"}{free.length > 0 && <b className="count">{free.length}</b>}</h2></div>
        {free.length === 0
          ? closed
            ? <div className="empty"><h2>Office hours are turned off for your cohort</h2><p>Your instructor has switched booking off for now. Any slot you already booked is still yours.</p></div>
            : <div className="empty"><h2>{student ? "No free slots right now" : "No open slots"}</h2><p>{student ? "Your instructor has not opened any, or they are all taken. You can also send them a message." : "Open a few slots and your students can book them."}</p>{student && <p><Link className="link" href="/messages">Go to messages</Link></p>}</div>
          : <ul className="slot-list">{free.map(s => (
              <li key={s.id}>
                <span className="slot-icon" aria-hidden="true"><Clock /></span>
                <div><strong><LocalTime value={s.startsAt} /></strong><span>{s.minutes} minutes{student || me.role === "ADMIN" ? ` · ${s.instructor}` : ""}{!student && place(s) ? ` · ${place(s)}` : ""}{!student && s.join ? " · meeting link set" : ""}</span></div>
                {student
                  ? bookedWith.has(s.instructorId)
                    ? <span className="metric-note">You already have a slot with {s.instructor.split(" ")[0]}</span>
                    : <Modal label="Book" title="Book this slot" secondary>
                        <ApiForm action={`/api/office-hours/${s.id}`} submitLabel="Book slot" success="Booked">
                          <p className="prose" style={{ marginTop: 0 }}><LocalTime value={s.startsAt} /> · {s.minutes} minutes with {s.instructor}</p>
                          <label className="field">What do you want to talk about?<input name="topic" maxLength={300} placeholder="Stuck on sliding window problems" /></label>
                        </ApiForm>
                      </Modal>
                  : <ActionButton action={`/api/office-hours/${s.id}`} method="DELETE" label="Remove" confirm="Remove this slot?" success="Slot removed" className="plain-button link" />}
              </li>
            ))}</ul>}
      </section>
      </div>
    </>
  );
}
