import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Modal } from "@/components/modal";
import { ApiForm } from "@/components/api-form";
import { ActionButton } from "@/components/action-button";
import { LocalTime } from "@/components/date-time-input";
import { currentUser } from "@/lib/auth";
import { listSlots, type Slot } from "@/lib/office";

export const dynamic = "force-dynamic";

const Req = () => <b className="req" aria-hidden="true">*</b>;

function Where({ s }: { s: Slot }) {
  if (!s.location) return null;
  return /^https?:\/\//.test(s.location) ? <a className="link" href={s.location} target="_blank" rel="noreferrer">Join link</a> : <span>{s.location}</span>;
}

export default async function OfficeHoursPage() {
  const me = await currentUser();
  if (!me) redirect("/login");
  const student = me.role === "STUDENT";
  const slots = await listSlots(me);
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
              <label className="field">Where<input name="location" maxLength={300} placeholder="Meeting link or room" /></label>
            </ApiForm>
          </Modal>
        )} />

      <section className="panel" aria-labelledby="oh-booked" style={{ marginBottom: 16 }}>
        <div className="panel-head"><h2 id="oh-booked">{student ? "Your bookings" : "Booked"}</h2></div>
        {booked.length === 0
          ? <p className="metric-note" style={{ margin: 0 }}>{student ? "You have no slot booked." : "No slot is booked yet."}</p>
          : <ul className="slot-list">{booked.map(s => (
              <li key={s.id}>
                <div><strong><LocalTime value={s.startsAt} /></strong><span>{s.minutes} minutes · {student ? `with ${s.instructor}` : <Link className="link" href={`/students/${s.studentId}`}>{s.student}</Link>}{!student && me.role === "ADMIN" ? ` · ${s.instructor}` : ""}{s.location ? <> · <Where s={s} /></> : null}</span>{s.topic && <span>Topic: {s.topic}</span>}</div>
                <ActionButton action={`/api/office-hours/${s.id}`} method="DELETE" label={student ? "Cancel booking" : "Cancel slot"} confirm={student ? "Cancel this booking? The slot goes back to your classmates." : `Cancel this slot? ${s.student} will be told.`} success="Cancelled" className="button secondary small" />
              </li>
            ))}</ul>}
      </section>

      <section className="panel" aria-labelledby="oh-free">
        <div className="panel-head"><h2 id="oh-free">{student ? "Free slots" : "Open and not booked"}</h2></div>
        {free.length === 0
          ? <div className="empty"><h2>{student ? "No free slots right now" : "No open slots"}</h2><p>{student ? "Your instructor has not opened any, or they are all taken. You can also send them a message." : "Open a few slots and your students can book them."}</p>{student && <p><Link className="link" href="/messages">Go to messages</Link></p>}</div>
          : <ul className="slot-list">{free.map(s => (
              <li key={s.id}>
                <div><strong><LocalTime value={s.startsAt} /></strong><span>{s.minutes} minutes{student || me.role === "ADMIN" ? ` · ${s.instructor}` : ""}{s.location && !student ? <> · <Where s={s} /></> : null}</span></div>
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
    </>
  );
}
