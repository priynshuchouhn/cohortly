import { notFound, redirect } from "next/navigation";
import { format } from "date-fns";
import Link from "next/link";
import { CalendarClock, ChevronLeft, CircleCheck, CircleDashed, CircleX, ClipboardCheck, Clock, MailQuestion, QrCode, Users } from "lucide-react";
import { AttendanceQr } from "@/components/attendance-qr";
import { ActionButton } from "@/components/action-button";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Absence, Attendance, Session, User } from "@/lib/models";
import { getSettings } from "@/lib/settings";
import { attendanceState } from "@/lib/services";
import { objectId } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Student = { _id: unknown; name: string };
type Record_ = { studentId: unknown; status: string; markedAt: Date; source?: string; overrideReason?: string };

export default async function SessionAttendance({ params }: { params: Promise<{ sessionId: string }> }) {
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role === "STUDENT") redirect("/attend");
  const { sessionId } = await params;
  if (!objectId.safeParse(sessionId).success) notFound();
  await connectDb();
  const query: Record<string, unknown> = { _id: sessionId, institutionId: me.institutionId };
  if (me.role === "INSTRUCTOR") query.instructorId = me.id;
  const session = await Session.findOne(query).populate("cohortId", "name").lean();
  if (!session) notFound();

  const [students, records] = await Promise.all([
    User.find({ institutionId: me.institutionId, cohortId: session.cohortId._id, role: "STUDENT", status: "ACTIVE" }).select("name").sort({ name: 1 }).lean() as Promise<Student[]>,
    Attendance.find({ sessionId }).select("studentId status markedAt source overrideReason").lean() as Promise<Record_[]>,
  ]);
  const byStudent = new Map(records.map(r => [String(r.studentId), r]));
  const [requests, settings]: [{ _id: unknown; studentId: unknown; reason: string; status: string }[], Awaited<ReturnType<typeof getSettings>>] = await Promise.all([
    Absence.find({ sessionId }).sort({ createdAt: 1 }).lean(),
    getSettings(me.institutionId),
  ]);
  const nameOf = new Map(students.map(s => [String(s._id), s.name]));
  const state = attendanceState(session, undefined, settings);
  const open = session.status === "SCHEDULED" && (state === "ON_TIME" || state === "LATE");
  const checkedIn = students.filter(s => ["PRESENT", "LATE"].includes(byStudent.get(String(s._id))?.status ?? "")).length;
  const editable = session.status !== "CANCELLED";
  const count = (status: string) => students.filter(x => byStudent.get(String(x._id))?.status === status).length;

  return (
    <div className="dash module-page session-page attendance-page">
      <header className={`module-hero${session.status === "CANCELLED" ? " cancelled" : ""}`}>
        <div className="dash-glow" aria-hidden="true" />
        <div className="module-hero-main">
          <Link className="back-link" href={`/sessions/${sessionId}`}><ChevronLeft aria-hidden="true" />Session details</Link>
          <div className="module-hero-title">
            <span className="module-num" aria-hidden="true"><ClipboardCheck /></span>
            <div>
              <span className={`session-status${open ? " live" : ""}`}>{open && <i aria-hidden="true" />}{open ? "Attendance open" : state === "NOT_OPEN" && session.status === "SCHEDULED" ? "Not open yet" : session.status === "CANCELLED" ? "Cancelled" : "Attendance closed"}</span>
              <h1>{session.title}</h1>
            </div>
          </div>
          <ul className="dash-chips">
            {session.cohortId?.name && <li><Users aria-hidden="true" />{session.cohortId.name}</li>}
            <li><CalendarClock aria-hidden="true" />{format(new Date(session.startsAt), "EEEE d MMM, h:mm a")}–{format(new Date(session.endsAt), "h:mm a")}</li>
          </ul>
        </div>
        <div className="module-hero-side" role="status">
          <div className="ring" style={{ "--p": students.length ? Math.round((checkedIn / students.length) * 100) : 0 } as React.CSSProperties} aria-hidden="true"><span>{checkedIn}/{students.length}</span></div>
          <div><strong>{checkedIn} of {students.length}</strong><span>checked in</span></div>
        </div>
        {session.status === "SCHEDULED" && state !== "NOT_OPEN" && (
          <div className="dash-actions">
            <ActionButton action={`/api/sessions/${sessionId}`} method="PATCH" body={{ status: "COMPLETED" }} label="Close session" confirm="Close this session? Everyone who has not checked in is recorded as absent." success="Session closed" />
          </div>
        )}
      </header>
      <ul className="stat-strip" aria-label="Summary">
        <li><span><CircleCheck aria-hidden="true" /></span><strong>{count("PRESENT")}</strong>present</li>
        <li><span><Clock aria-hidden="true" /></span><strong>{count("LATE")}</strong>late</li>
        <li><span><CircleX aria-hidden="true" /></span><strong>{count("ABSENT")}</strong>absent</li>
        <li><span><CircleDashed aria-hidden="true" /></span><strong>{students.filter(x => !byStudent.get(String(x._id))).length}</strong>not recorded</li>
      </ul>
      <div className="detail-grid">
        <section className="panel qr-panel">
          <div className="panel-head"><h2><span className="head-icon"><QrCode aria-hidden="true" /></span>Check-in code</h2></div>
          {open ? (
            <AttendanceQr sessionId={sessionId} />
          ) : (
            <div className="empty">
              <h2>{state === "NOT_OPEN" ? "Attendance is not open yet" : session.status !== "SCHEDULED" ? `This session is ${session.status.toLowerCase()}` : "Attendance has closed"}</h2>
              <p>{state === "NOT_OPEN" ? `The code appears ${settings.attendanceOpensBeforeMinutes} minutes before the session starts.` : "Use the P, L and A buttons to correct the record."}</p>
            </div>
          )}
        </section>
        <div className="stack">
        {requests.length > 0 && (
          <section className="panel">
            <div className="panel-head"><h2><span className="head-icon"><MailQuestion aria-hidden="true" /></span>Absence requests</h2><span className="metric-note">{requests.filter(r => r.status === "PENDING").length} to decide</span></div>
            <div className="problem-list">
              {requests.map(r => (
                <div className="problem" key={String(r._id)} style={{ alignItems: "flex-start" }}>
                  <div><strong>{nameOf.get(String(r.studentId)) ?? "Student"}</strong><span className="metric-note" style={{ whiteSpace: "pre-wrap" }}>{r.reason}</span></div>
                  {r.status === "PENDING" ? (
                    <span className="seg" style={{ flex: "none" }}>
                      <ActionButton action={`/api/absences/${r._id}`} method="PATCH" body={{ status: "APPROVED" }} label="Approve" className="button small" success="Absence approved" />
                      <ActionButton action={`/api/absences/${r._id}`} method="PATCH" body={{ status: "DECLINED" }} label="Decline" className="button small secondary" success="Absence declined" />
                    </span>
                  ) : <span className={`pill ${r.status === "APPROVED" ? "" : "amber"}`}>{r.status.toLowerCase()}</span>}
                </div>
              ))}
            </div>
          </section>
        )}
        <section className="panel">
          <div className="panel-head"><h2><span className="head-icon"><Users aria-hidden="true" /></span>Roster<b className="count">{students.length}</b></h2></div>
          <div className="problem-list roster-list">
            {students.length === 0 && <div className="empty">No active students in this cohort.</div>}
            {students.map(s => {
              const record = byStudent.get(String(s._id));
              return (
                <div className={`problem mark-${(record?.status ?? "none").toLowerCase()}`} key={String(s._id)}>
                  <span className="avatar" aria-hidden="true">{s.name.trim().charAt(0).toUpperCase()}</span>
                  <div>
                    <strong>{s.name}</strong>
                    <span className="metric-note">{record ? `${record.status.toLowerCase()} · ${format(new Date(record.markedAt), "h:mm a")}${record.source === "MANUAL" ? " · set by staff" : record.source === "SYSTEM" ? " · automatic" : ""}` : "not recorded"}</span>
                  </div>
                  {editable && (
                    <span className="seg" role="group" aria-label={`Attendance for ${s.name}`}>
                      {(["PRESENT", "LATE", "ABSENT"] as const).map(status => (
                        <ActionButton
                          key={status}
                          action="/api/attendance/manual"
                          body={{ sessionId, studentId: String(s._id), status }}
                          label={status[0]}
                          title={`Mark ${status.toLowerCase()}`}
                          className={`button small ${record?.status === status ? "on" : "secondary"}`}
                          disabled={record?.status === status}
                        />
                      ))}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </section>
        </div>
      </div>
    </div>
  );
}
