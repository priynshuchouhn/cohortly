import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { format } from "date-fns";
import { PageHeader } from "@/components/page-header";
import { AttendanceQr } from "@/components/attendance-qr";
import { ActionButton } from "@/components/action-button";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Attendance, Session, User } from "@/lib/models";
import { attendanceState } from "@/lib/services";
import { objectId } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Student = { _id: unknown; name: string };
type Record_ = { studentId: unknown; status: string; markedAt: Date; source?: string; overrideReason?: string };

export default async function SessionAttendance({ params }: { params: Promise<{ sessionId: string }> }) {
  const me = (await currentUser())!;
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
  const state = attendanceState(session);
  const open = session.status === "SCHEDULED" && (state === "ON_TIME" || state === "LATE");
  const checkedIn = students.filter(s => ["PRESENT", "LATE"].includes(byStudent.get(String(s._id))?.status ?? "")).length;
  const editable = session.status !== "CANCELLED";

  return (
    <>
      <PageHeader
        title={session.title}
        subtitle={`${session.cohortId?.name} · ${format(new Date(session.startsAt), "EEEE d MMM, h:mm a")}–${format(new Date(session.endsAt), "h:mm a")}`}
        action={
          <>
            {session.status === "SCHEDULED" && state !== "NOT_OPEN" && (
              <ActionButton action={`/api/sessions/${sessionId}`} method="PATCH" body={{ status: "COMPLETED" }} label="Close session" confirm="Close this session? Everyone who has not checked in is recorded as absent." success="Session closed" />
            )}
            <Link className="button secondary" href={`/sessions/${sessionId}`}>Session details</Link>
          </>
        }
      />
      <div className="detail-grid">
        <section className="panel">
          {open ? (
            <AttendanceQr sessionId={sessionId} />
          ) : (
            <div className="empty">
              <h2>{state === "NOT_OPEN" ? "Attendance is not open yet" : session.status !== "SCHEDULED" ? `This session is ${session.status.toLowerCase()}` : "Attendance has closed"}</h2>
              <p>{state === "NOT_OPEN" ? "The code appears 15 minutes before the session starts." : "Use the P, L and A buttons to correct the record."}</p>
            </div>
          )}
        </section>
        <section className="panel">
          <div className="panel-head"><h2>Roster</h2><strong>{checkedIn}/{students.length}</strong></div>
          <div className="problem-list">
            {students.length === 0 && <div className="empty">No active students in this cohort.</div>}
            {students.map(s => {
              const record = byStudent.get(String(s._id));
              return (
                <div className="problem" key={String(s._id)}>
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
    </>
  );
}
