import Link from "next/link";
import { redirect } from "next/navigation";
import { JoinRequests } from "@/components/join-requests";
import { listJoinRequests, showCode } from "@/lib/join";
import { ImportPeople } from "@/components/import-people";
import { Filters, Pager } from "@/components/pager";
import { pageOf, peopleFilter } from "@/lib/listing";
import { format } from "date-fns";
import { listCourses } from "@/lib/courses";
import { PageHeader } from "@/components/page-header";
import { Modal } from "@/components/modal";
import { ApiForm } from "@/components/api-form";
import { ActionButton } from "@/components/action-button";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Types } from "mongoose";
import { Cohort, User } from "@/lib/models";
import { peopleScope, staffCohortIds } from "@/lib/services";

export const dynamic = "force-dynamic";

type Person = { enrollmentDate?: Date; _id: unknown; name: string; email: string; role: string; status: string; leetcodeUsername?: string; leetcode?: { easy?: number; medium?: number; hard?: number; syncedAt?: Date; error?: string }; cohortId?: { _id: unknown; name?: string } };
type CohortRow = { courseId?: unknown; _id: unknown; name: string; code: string; status: string; startDate?: Date; endDate?: Date; instructorIds?: { _id: unknown; name?: string }[]; joinCode?: string; joinOpen?: boolean };
const day = (d?: Date) => (d ? new Date(d).toISOString().slice(0, 10) : undefined);

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function People({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role === "STUDENT") redirect("/dashboard");
  const admin = me.role === "ADMIN";
  await connectDb();
  const cohortIds = await staffCohortIds(me);
  const cohortQuery: Record<string, unknown> = { institutionId: me.institutionId };
  if (cohortIds) cohortQuery._id = { $in: cohortIds };
  const scope = await peopleScope(me);
  const conditions = { $and: [scope, peopleFilter(params)] };
  const { page, skip, limit } = pageOf(params);
  const courses = await listCourses(me.institutionId);
  const [people, total, everyone, instructors, cohorts, counts] = await Promise.all([
    User.find(conditions).select("-passwordHash").populate("cohortId", "name").sort({ role: 1, name: 1 }).skip(skip).limit(limit).lean() as Promise<Person[]>,
    User.countDocuments(conditions),
    User.countDocuments(scope),
    User.find({ $and: [scope, { role: "INSTRUCTOR" }] }).select("name cohortId").populate("cohortId", "name").sort({ name: 1 }).lean() as Promise<Person[]>,
    Cohort.find(cohortQuery).populate("instructorIds", "name").sort({ startDate: -1 }).lean() as Promise<CohortRow[]>,
    User.aggregate([{ $match: { institutionId: new Types.ObjectId(me.institutionId), role: "STUDENT" } }, { $group: { _id: "$cohortId", n: { $sum: 1 } } }]) as Promise<{ _id: unknown; n: number }[]>,
  ]);
  const waiting = (await listJoinRequests(me) as { _id: unknown; createdAt: Date; cohortId?: { name?: string }; userId?: { name?: string; email?: string } }[])
    .map(r => ({ id: String(r._id), name: r.userId?.name ?? "—", email: r.userId?.email ?? "", cohort: r.cohortId?.name ?? "—", asked: format(new Date(r.createdAt), "d MMM, HH:mm") }));
  const members = (cohort: CohortRow) => counts.find(c => String(c._id) === String(cohort._id))?.n ?? 0;
  const filtered = ["q", "role", "status", "cohort"].some(k => one(params[k]));

  return (
    <>
      <PageHeader
        title="People"
        subtitle={admin ? `${everyone} people in your institution` : `${everyone} people in your cohorts`}
        action={
          <>
            <ActionButton action="/api/leetcode/sync" label="Sync LeetCode" success="LeetCode profiles refreshed" title="Refresh solved counts from LeetCode" />
            <Modal label="New cohort" title="New cohort" secondary>
              <ApiForm action="/api/cohorts" submitLabel="Create cohort" success="Cohort created">
                <label className="field"><span>Name<b className="req" aria-hidden="true">*</b></span><input name="name" minLength={2} required placeholder="DSA Autumn 2027" /></label>
                <label className="field"><span>Short code<b className="req" aria-hidden="true">*</b></span><input name="code" minLength={2} maxLength={12} required placeholder="DSA27B" /></label>
                <label className="field">Course<select name="courseId" defaultValue={String(courses[0]._id)}>{courses.map(k => <option key={String(k._id)} value={String(k._id)}>{k.name}</option>)}</select></label>
                <div className="form-row">
                  <label className="field"><span>Starts<b className="req" aria-hidden="true">*</b></span><input name="startDate" type="date" required /></label>
                  <label className="field"><span>Ends<b className="req" aria-hidden="true">*</b></span><input name="endDate" type="date" required /></label>
                </div>
                {admin ? (
                  <label className="field">Instructors <span className="optional">hold Ctrl or Cmd to pick several</span>
                    <select name="instructorIds" multiple size={Math.min(5, Math.max(2, instructors.length))}>
                      {instructors.map(i => <option key={String(i._id)} value={String(i._id)}>{i.name}</option>)}
                    </select>
                  </label>
                ) : <p className="prose" style={{ margin: 0 }}>You will be the instructor of this cohort. Students join it with a join code that is created for you.</p>}
              </ApiForm>
            </Modal>
            {admin && <>
            <Modal label="Import CSV" title="Import people" secondary><ImportPeople /></Modal>
            <Modal label="Add person" title="Add person">
              <ApiForm
                action="/api/people"
                submitLabel="Create account"
                success="Account created"
                reveal={{ field: "temporaryPassword", label: "Temporary password", note: "Share this with them privately. It is shown only once, and they must replace it when they first sign in." }}
              >
                <label className="field"><span>Full name<b className="req" aria-hidden="true">*</b></span><input name="name" minLength={2} required /></label>
                <label className="field"><span>Email address<b className="req" aria-hidden="true">*</b></span><input name="email" type="email" required /></label>
                <div className="form-row">
                  <label className="field"><span>Role<b className="req" aria-hidden="true">*</b></span><select name="role" defaultValue="STUDENT" required><option value="STUDENT">Student</option><option value="INSTRUCTOR">Instructor</option></select>
                  </label>
                  <label className="field">Cohort
                    <select name="cohortId" defaultValue="">
                      <option value="">None</option>
                      {cohorts.map(c => <option key={String(c._id)} value={String(c._id)}>{c.name}</option>)}
                    </select>
                  </label>
                </div>
                <label className="field">LeetCode username <input name="leetcodeUsername" /></label>
              </ApiForm>
            </Modal>
            </>}
          </>
        }
      />
      <div className="stack">
        {waiting.length > 0 && <JoinRequests requests={waiting} />}
        <div className="table-wrap">
          <table>
            <thead><tr><th>Cohort</th><th>Course</th><th>Code</th><th>Dates</th><th>Instructors</th><th>Students</th><th>Join code</th><th>Status</th><th /></tr></thead>
            <tbody>
              {cohorts.length ? cohorts.map(c => (
                <tr key={String(c._id)}>
                  <td><strong>{c.name}</strong></td>
                  <td>{courses.find(k => String(k._id) === String(c.courseId))?.name ?? courses[0].name}</td>
                  <td>{c.code}</td>
                  <td>{c.startDate ? format(new Date(c.startDate), "d MMM yyyy") : "—"} – {c.endDate ? format(new Date(c.endDate), "d MMM yyyy") : "—"}</td>
                  <td>{[...(c.instructorIds ?? []).map(i => i.name), ...instructors.filter(p => String(p.cohortId?._id) === String(c._id)).map(p => p.name)].filter((n, i, all) => n && all.indexOf(n) === i).join(", ") || "—"}</td>
                  <td>{members(c)}</td>
                  <td>
                    {c.joinCode ? (
                      <div className="join-code">
                        <code title="Students enter this after they sign in">{showCode(c.joinCode)}</code>
                        {c.joinOpen === false && <span className="pill grey">closed</span>}
                        <span className="join-code-actions">
                          <ActionButton action={`/api/cohorts/${c._id}/join-code`} body={{ action: "ROTATE" }} label="New code" className="plain-button link" confirm={`Replace the join code for ${c.name}? The current code stops working straight away.`} success="New join code created" />
                          <ActionButton action={`/api/cohorts/${c._id}/join-code`} body={{ action: c.joinOpen === false ? "OPEN" : "CLOSE" }} label={c.joinOpen === false ? "Open joining" : "Close joining"} className="plain-button link" success={c.joinOpen === false ? "Students can join again" : "Joining closed"} />
                        </span>
                      </div>
                    ) : <ActionButton action={`/api/cohorts/${c._id}/join-code`} body={{ action: "ROTATE" }} label="Create join code" className="button secondary small" success="Join code created" />}
                  </td>
                  <td><span className={`pill ${c.status === "ACTIVE" ? "" : "grey"}`}>{c.status.toLowerCase()}</span></td>
                  {(
                    <td>
                      <Modal label="Edit" title={`Edit ${c.name}`} link>
                        <ApiForm action={`/api/cohorts/${c._id}`} method="PATCH" submitLabel="Save changes" success="Cohort updated">
                          <label className="field"><span>Name<b className="req" aria-hidden="true">*</b></span><input name="name" minLength={2} required defaultValue={c.name} /></label>
                          <label className="field">Course<select name="courseId" defaultValue={String(c.courseId ?? courses[0]._id)}>{courses.map(k => <option key={String(k._id)} value={String(k._id)}>{k.name}</option>)}</select></label>
                          <div className="form-row">
                            <label className="field"><span>Short code<b className="req" aria-hidden="true">*</b></span><input name="code" minLength={2} maxLength={12} required defaultValue={c.code} /></label>
                            <label className="field">Status
                              <select name="status" defaultValue={c.status}><option value="UPCOMING">Upcoming</option><option value="ACTIVE">Active</option><option value="COMPLETED">Completed</option></select>
                            </label>
                          </div>
                          <div className="form-row">
                            <label className="field">Starts<input name="startDate" type="date" defaultValue={day(c.startDate)} /></label>
                            <label className="field">Ends<input name="endDate" type="date" defaultValue={day(c.endDate)} /></label>
                          </div>
                          {admin && <label className="field">Instructors <span className="optional">hold Ctrl or Cmd to pick several</span>
                            <select name="instructorIds" multiple size={Math.min(5, Math.max(2, instructors.length))} defaultValue={(c.instructorIds ?? []).map(i => String(i._id))}>
                              {instructors.map(i => <option key={String(i._id)} value={String(i._id)}>{i.name}</option>)}
                            </select>
                          </label>}
                        </ApiForm>
                      </Modal>
                    </td>
                  )}
                </tr>
              )) : <tr><td colSpan={9} className="empty">No cohorts yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <div>
        <Filters path="/people" active={filtered}>
          <input type="search" name="q" defaultValue={one(params.q)} placeholder="Search by name or email" aria-label="Search by name or email" />
          <select name="role" defaultValue={one(params.role)} aria-label="Role"><option value="">Any role</option><option value="STUDENT">Students</option><option value="INSTRUCTOR">Instructors</option><option value="ADMIN">Admins</option></select>
          {cohorts.length > 1 && <select name="cohort" defaultValue={one(params.cohort)} aria-label="Cohort"><option value="">All cohorts</option>{cohorts.map(c => <option key={String(c._id)} value={String(c._id)}>{c.name}</option>)}</select>}
          <select name="status" defaultValue={one(params.status)} aria-label="Account status"><option value="">Any account</option><option value="ACTIVE">Active</option><option value="INACTIVE">Deactivated</option></select>
        </Filters>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Role</th><th>Cohort</th><th>Account</th><th>LeetCode</th>{admin && <th />}</tr></thead>
            <tbody>
              {people.map(p => (
                <tr key={String(p._id)}>
                  <td><strong>{p.role === "STUDENT" ? <Link className="row-link" href={`/students/${p._id}`}>{p.name}</Link> : p.name}</strong><br /><span className="metric-note">{p.email}</span></td>
                  <td>{p.role.toLowerCase()}</td>
                  <td>{p.cohortId?.name || "—"}</td>
                  <td><span className={`pill ${p.status === "ACTIVE" ? "" : "grey"}`}>{p.status.toLowerCase()}</span></td>
                  <td>
                    {p.leetcodeUsername || "Not connected"}
                    {p.leetcodeUsername && (
                      <span className="metric-note" style={{ display: "block" }}>
                        {p.leetcode?.error ? p.leetcode.error : p.leetcode?.syncedAt ? `${p.leetcode.easy ?? 0} easy · ${p.leetcode.medium ?? 0} medium · ${p.leetcode.hard ?? 0} hard` : "Not synced yet"}
                      </span>
                    )}
                  </td>
                  {admin && (
                    <td>
                      <Modal label="Edit" title={`Edit ${p.name}`} link>
                        <ApiForm action={`/api/people/${p._id}`} method="PATCH" submitLabel="Save changes" success="Account updated">
                          <label className="field"><span>Full name<b className="req" aria-hidden="true">*</b></span><input name="name" minLength={2} required defaultValue={p.name} /></label>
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
                          <label className="field">LeetCode username<input name="leetcodeUsername" data-empty="null" defaultValue={p.leetcodeUsername} /></label>
                          {p.role === "STUDENT" && <label className="field">Joined on <span className="optional">sessions and deadlines before this date are not counted against them</span><input name="enrollmentDate" type="date" defaultValue={p.enrollmentDate ? new Date(p.enrollmentDate).toISOString().slice(0, 10) : undefined} /></label>}
                        </ApiForm>
                        <div className="divider">or</div>
                        <ApiForm
                          action={`/api/people/${p._id}`}
                          method="PATCH"
                          submitLabel="Reset password"
                          success="Password reset"
                          reveal={{ field: "temporaryPassword", label: "New temporary password", note: "They are signed out everywhere and must choose a new password when they next sign in." }}
                        >
                          <input type="checkbox" name="resetPassword" defaultChecked hidden readOnly />
                        </ApiForm>
                      </Modal>
                    </td>
                  )}
                </tr>
              ))}
              {people.length === 0 && <tr><td colSpan={6} className="empty">{filtered ? "No one matches these filters." : "No people yet."}</td></tr>}
            </tbody>
          </table>
        </div>
        <Pager path="/people" params={params} page={page} total={total} noun="people" />
        </div>
      </div>
    </>
  );
}
