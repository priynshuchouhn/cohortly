import { redirect } from "next/navigation";
import { format } from "date-fns";
import { PageHeader } from "@/components/page-header";
import { Modal } from "@/components/modal";
import { ApiForm } from "@/components/api-form";
import { ActionButton } from "@/components/action-button";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Cohort, User } from "@/lib/models";
import { peopleScope, staffCohortIds } from "@/lib/services";

export const dynamic = "force-dynamic";

type Person = { _id: unknown; name: string; email: string; role: string; status: string; leetcodeUsername?: string; leetcode?: { easy?: number; medium?: number; hard?: number; syncedAt?: Date; error?: string }; cohortId?: { _id: unknown; name?: string } };
type CohortRow = { _id: unknown; name: string; code: string; status: string; startDate?: Date; endDate?: Date; instructorIds?: { _id: unknown; name?: string }[] };
const day = (d?: Date) => (d ? new Date(d).toISOString().slice(0, 10) : undefined);

export default async function People() {
  const me = (await currentUser())!;
  if (me.role === "STUDENT") redirect("/dashboard");
  const admin = me.role === "ADMIN";
  await connectDb();
  const cohortIds = await staffCohortIds(me);
  const cohortQuery: Record<string, unknown> = { institutionId: me.institutionId };
  if (cohortIds) cohortQuery._id = { $in: cohortIds };
  const [people, cohorts] = await Promise.all([
    User.find(await peopleScope(me)).select("-passwordHash").populate("cohortId", "name").sort({ role: 1, name: 1 }).lean() as Promise<Person[]>,
    Cohort.find(cohortQuery).populate("instructorIds", "name").sort({ startDate: -1 }).lean() as Promise<CohortRow[]>,
  ]);
  const instructors = people.filter(p => p.role === "INSTRUCTOR");
  const members = (cohort: CohortRow) => people.filter(p => p.role === "STUDENT" && String(p.cohortId?._id) === String(cohort._id)).length;

  return (
    <>
      <PageHeader
        title="People"
        subtitle={admin ? `${people.length} people in your institution` : `${people.length} people in your cohorts`}
        action={
          <>
            <ActionButton action="/api/leetcode/sync" label="Sync LeetCode" success="LeetCode profiles refreshed" title="Refresh solved counts from LeetCode" />
            {admin && <>
            <Modal label="New cohort" title="New cohort" secondary>
              <ApiForm action="/api/cohorts" submitLabel="Create cohort" success="Cohort created">
                <label className="field">Name<input name="name" minLength={2} required placeholder="DSA Autumn 2027" /></label>
                <label className="field">Short code<input name="code" minLength={2} maxLength={12} required placeholder="DSA27B" /></label>
                <div className="form-row">
                  <label className="field">Starts<input name="startDate" type="date" required /></label>
                  <label className="field">Ends<input name="endDate" type="date" required /></label>
                </div>
              </ApiForm>
            </Modal>
            <Modal label="Add person" title="Add person">
              <ApiForm
                action="/api/people"
                submitLabel="Create account"
                success="Account created"
                reveal={{ field: "temporaryPassword", label: "Temporary password", note: "Share this with them privately. It is shown only once, and they must replace it when they first sign in." }}
              >
                <label className="field">Full name<input name="name" minLength={2} required /></label>
                <label className="field">Email address<input name="email" type="email" required /></label>
                <div className="form-row">
                  <label className="field">Role
                    <select name="role" defaultValue="STUDENT" required><option value="STUDENT">Student</option><option value="INSTRUCTOR">Instructor</option></select>
                  </label>
                  <label className="field">Cohort
                    <select name="cohortId" defaultValue="">
                      <option value="">None</option>
                      {cohorts.map(c => <option key={String(c._id)} value={String(c._id)}>{c.name}</option>)}
                    </select>
                  </label>
                </div>
                <label className="field">LeetCode username <span className="optional">optional</span><input name="leetcodeUsername" /></label>
              </ApiForm>
            </Modal>
            </>}
          </>
        }
      />
      <div className="stack">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Cohort</th><th>Code</th><th>Dates</th><th>Instructors</th><th>Students</th><th>Status</th>{admin && <th />}</tr></thead>
            <tbody>
              {cohorts.length ? cohorts.map(c => (
                <tr key={String(c._id)}>
                  <td><strong>{c.name}</strong></td>
                  <td>{c.code}</td>
                  <td>{c.startDate ? format(new Date(c.startDate), "d MMM yyyy") : "—"} – {c.endDate ? format(new Date(c.endDate), "d MMM yyyy") : "—"}</td>
                  <td>{[...(c.instructorIds ?? []).map(i => i.name), ...people.filter(p => p.role === "INSTRUCTOR" && String(p.cohortId?._id) === String(c._id)).map(p => p.name)].filter((n, i, all) => n && all.indexOf(n) === i).join(", ") || "—"}</td>
                  <td>{members(c)}</td>
                  <td><span className={`pill ${c.status === "ACTIVE" ? "" : "grey"}`}>{c.status.toLowerCase()}</span></td>
                  {admin && (
                    <td>
                      <Modal label="Edit" title={`Edit ${c.name}`} link>
                        <ApiForm action={`/api/cohorts/${c._id}`} method="PATCH" submitLabel="Save changes" success="Cohort updated">
                          <label className="field">Name<input name="name" minLength={2} required defaultValue={c.name} /></label>
                          <div className="form-row">
                            <label className="field">Short code<input name="code" minLength={2} maxLength={12} required defaultValue={c.code} /></label>
                            <label className="field">Status
                              <select name="status" defaultValue={c.status}><option value="UPCOMING">Upcoming</option><option value="ACTIVE">Active</option><option value="COMPLETED">Completed</option></select>
                            </label>
                          </div>
                          <div className="form-row">
                            <label className="field">Starts<input name="startDate" type="date" defaultValue={day(c.startDate)} /></label>
                            <label className="field">Ends<input name="endDate" type="date" defaultValue={day(c.endDate)} /></label>
                          </div>
                          <label className="field">Instructors <span className="optional">hold Ctrl or Cmd to pick several</span>
                            <select name="instructorIds" multiple size={Math.min(5, Math.max(2, instructors.length))} defaultValue={(c.instructorIds ?? []).map(i => String(i._id))}>
                              {instructors.map(i => <option key={String(i._id)} value={String(i._id)}>{i.name}</option>)}
                            </select>
                          </label>
                        </ApiForm>
                      </Modal>
                    </td>
                  )}
                </tr>
              )) : <tr><td colSpan={7} className="empty">No cohorts yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Role</th><th>Cohort</th><th>Account</th><th>LeetCode</th>{admin && <th />}</tr></thead>
            <tbody>
              {people.map(p => (
                <tr key={String(p._id)}>
                  <td><strong>{p.name}</strong><br /><span className="metric-note">{p.email}</span></td>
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
                          <label className="field">Full name<input name="name" minLength={2} required defaultValue={p.name} /></label>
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
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
