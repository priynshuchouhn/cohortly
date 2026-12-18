import { Modal } from "@/components/modal";
import { ApiForm } from "@/components/api-form";

type Option = { _id: unknown; name?: string };
export type CohortRow = { _id: unknown; name: string; code: string; status: string; courseId?: unknown; startDate?: Date; endDate?: Date; instructorIds?: Option[]; joinCode?: string; joinOpen?: boolean };
export type PersonRow = { _id: unknown; name: string; email: string; role: string; status: string; leetcodeUsername?: string; enrollmentDate?: Date; cohortId?: Option | null };

const day = (d?: Date) => (d ? new Date(d).toISOString().slice(0, 10) : undefined);
const Req = () => <b className="req" aria-hidden="true">*</b>;

function InstructorPicker({ instructors, selected }: { instructors: Option[]; selected?: string[] }) {
  return (
    <label className="field">Instructors <span className="optional">hold Ctrl or Cmd to pick several</span>
      <select name="instructorIds" multiple size={Math.min(5, Math.max(2, instructors.length))} defaultValue={selected}>
        {instructors.map(i => <option key={String(i._id)} value={String(i._id)}>{i.name}</option>)}
      </select>
    </label>
  );
}

/** Admins choose the instructors; an instructor who creates a cohort teaches it. */
export function NewCohort({ courses, instructors, admin }: { courses: Option[]; instructors: Option[]; admin: boolean }) {
  return (
    <Modal label="New cohort" title="New cohort">
      <ApiForm action="/api/cohorts" submitLabel="Create cohort" success="Cohort created">
        <label className="field"><span>Name<Req /></span><input name="name" minLength={2} required placeholder="DSA Autumn 2027" /></label>
        <label className="field"><span>Short code<Req /></span><input name="code" minLength={2} maxLength={12} required placeholder="DSA27B" /></label>
        <label className="field">Course<select name="courseId" defaultValue={String(courses[0]?._id)}>{courses.map(k => <option key={String(k._id)} value={String(k._id)}>{k.name}</option>)}</select></label>
        <div className="form-row">
          <label className="field"><span>Starts<Req /></span><input name="startDate" type="date" required /></label>
          <label className="field"><span>Ends<Req /></span><input name="endDate" type="date" required /></label>
        </div>
        {admin ? <InstructorPicker instructors={instructors} /> : <p className="prose" style={{ margin: 0 }}>You will be the instructor of this cohort. Students join it with a join code that is created for you.</p>}
      </ApiForm>
    </Modal>
  );
}

export function EditCohort({ cohort: c, courses, instructors, admin, link }: { cohort: CohortRow; courses: Option[]; instructors: Option[]; admin: boolean; link?: boolean }) {
  return (
    <Modal label="Edit" title={`Edit ${c.name}`} link={link} secondary={!link}>
      <ApiForm action={`/api/cohorts/${c._id}`} method="PATCH" submitLabel="Save changes" success="Cohort updated">
        <label className="field"><span>Name<Req /></span><input name="name" minLength={2} required defaultValue={c.name} /></label>
        <label className="field">Course<select name="courseId" defaultValue={String(c.courseId ?? courses[0]?._id)}>{courses.map(k => <option key={String(k._id)} value={String(k._id)}>{k.name}</option>)}</select></label>
        <div className="form-row">
          <label className="field"><span>Short code<Req /></span><input name="code" minLength={2} maxLength={12} required defaultValue={c.code} /></label>
          <label className="field">Status
            <select name="status" defaultValue={c.status}><option value="UPCOMING">Upcoming</option><option value="ACTIVE">Active</option><option value="COMPLETED">Completed</option></select>
          </label>
        </div>
        <div className="form-row">
          <label className="field">Starts<input name="startDate" type="date" defaultValue={day(c.startDate)} /></label>
          <label className="field">Ends<input name="endDate" type="date" defaultValue={day(c.endDate)} /></label>
        </div>
        {admin && <InstructorPicker instructors={instructors} selected={(c.instructorIds ?? []).map(i => String(i._id))} />}
      </ApiForm>
    </Modal>
  );
}

/** Creates a student or an instructor; the role is fixed by the page it is used on. */
export function AddPerson({ role, cohorts }: { role: "STUDENT" | "INSTRUCTOR"; cohorts: Option[] }) {
  const noun = role === "STUDENT" ? "student" : "instructor";
  return (
    <Modal label={`Add ${noun}`} title={`Add ${noun}`}>
      <ApiForm action="/api/people" submitLabel="Create account" success="Account created"
        reveal={{ field: "temporaryPassword", label: "Temporary password", note: "Share this with them privately. It is shown only once, and they must replace it when they first sign in." }}>
        <input type="hidden" name="role" value={role} />
        <label className="field"><span>Full name<Req /></span><input name="name" minLength={2} required /></label>
        <label className="field"><span>Email address<Req /></span><input name="email" type="email" required /></label>
        <label className="field">Cohort
          <select name="cohortId" defaultValue=""><option value="">None</option>{cohorts.map(c => <option key={String(c._id)} value={String(c._id)}>{c.name}</option>)}</select>
        </label>
        {role === "STUDENT" && <label className="field">LeetCode username <input name="leetcodeUsername" /></label>}
      </ApiForm>
    </Modal>
  );
}

export function EditPerson({ person: p, cohorts, link }: { person: PersonRow; cohorts: Option[]; link?: boolean }) {
  return (
    <Modal label="Edit" title={`Edit ${p.name}`} link={link} secondary={!link}>
      <ApiForm action={`/api/people/${p._id}`} method="PATCH" submitLabel="Save changes" success="Account updated">
        <label className="field"><span>Full name<Req /></span><input name="name" minLength={2} required defaultValue={p.name} /></label>
        <div className="form-row">
          <label className="field">Cohort
            <select name="cohortId" data-empty="null" defaultValue={p.cohortId ? String(p.cohortId._id) : ""}>
              <option value="">None</option>
              {cohorts.map(c => <option key={String(c._id)} value={String(c._id)}>{c.name}</option>)}
            </select>
          </label>
          <label className="field">Account
            <select name="status" defaultValue={p.status === "ACTIVE" ? "ACTIVE" : "INACTIVE"}><option value="ACTIVE">Active</option><option value="INACTIVE">Deactivated (cannot sign in)</option></select>
          </label>
        </div>
        {p.role === "STUDENT" && <label className="field">LeetCode username<input name="leetcodeUsername" data-empty="null" defaultValue={p.leetcodeUsername} /></label>}
        {p.role === "STUDENT" && <label className="field">Joined on <span className="optional">sessions and deadlines before this date are not counted against them</span><input name="enrollmentDate" type="date" defaultValue={day(p.enrollmentDate)} /></label>}
      </ApiForm>
      <div className="divider">or</div>
      <ApiForm action={`/api/people/${p._id}`} method="PATCH" submitLabel="Reset password" success="Password reset"
        reveal={{ field: "temporaryPassword", label: "New temporary password", note: "They are signed out everywhere and must choose a new password when they next sign in." }}>
        <input type="checkbox" name="resetPassword" defaultChecked hidden readOnly />
      </ApiForm>
    </Modal>
  );
}
