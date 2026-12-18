import Link from "next/link";
import { redirect } from "next/navigation";
import { format } from "date-fns";
import { PageHeader } from "@/components/page-header";
import { Modal } from "@/components/modal";
import { ActionButton } from "@/components/action-button";
import { ImportPeople } from "@/components/import-people";
import { JoinRequests } from "@/components/join-requests";
import { Filters, Pager } from "@/components/pager";
import { AddPerson, EditPerson, type PersonRow } from "@/components/people-forms";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { listJoinRequests } from "@/lib/join";
import { pageOf, peopleFilter } from "@/lib/listing";
import { Cohort, User } from "@/lib/models";
import { peopleScope, staffCohortIds } from "@/lib/services";

export const dynamic = "force-dynamic";

type Student = PersonRow & { leetcode?: { easy?: number; medium?: number; hard?: number; syncedAt?: Date; error?: string } };
type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function Students({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role === "STUDENT") redirect("/dashboard");
  const admin = me.role === "ADMIN";
  await connectDb();
  const mine = await staffCohortIds(me);
  const cohortQuery: Record<string, unknown> = { institutionId: me.institutionId };
  if (mine) cohortQuery._id = { $in: mine };
  const scope = { $and: [await peopleScope(me), { role: "STUDENT" }] };
  const conditions = { $and: [scope, peopleFilter({ ...params, role: undefined })] };
  const { page, skip, limit } = pageOf(params);
  const [students, total, everyone, cohorts, requests] = await Promise.all([
    User.find(conditions).select("-passwordHash").populate("cohortId", "name").sort({ name: 1 }).skip(skip).limit(limit).lean() as Promise<Student[]>,
    User.countDocuments(conditions),
    User.countDocuments(scope),
    Cohort.find(cohortQuery).select("name").sort({ startDate: -1 }).lean() as Promise<{ _id: unknown; name: string }[]>,
    listJoinRequests(me) as Promise<{ _id: unknown; createdAt: Date; cohortId?: { name?: string }; userId?: { name?: string; email?: string } }[]>,
  ]);
  const waiting = requests.map(r => ({ id: String(r._id), name: r.userId?.name ?? "—", email: r.userId?.email ?? "", cohort: r.cohortId?.name ?? "—", asked: format(new Date(r.createdAt), "d MMM, HH:mm") }));
  const filtered = ["q", "status", "cohort"].some(k => one(params[k]));
  return (
    <>
      <PageHeader
        title="Students"
        subtitle={admin ? `${everyone} in your institution` : `${everyone} in your cohorts`}
        action={
          <>
            <ActionButton action="/api/leetcode/sync" label="Sync LeetCode" success="LeetCode profiles refreshed" title="Refresh solved counts from LeetCode" />
            {admin && <>
              <Modal label="Import CSV" title="Import people" secondary><ImportPeople /></Modal>
              <AddPerson role="STUDENT" cohorts={cohorts} />
            </>}
          </>
        }
      />
      <div className="stack">
        {waiting.length > 0 && <JoinRequests requests={waiting} />}
        <div>
          <Filters path="/students" active={filtered}>
            <input type="search" name="q" defaultValue={one(params.q)} placeholder="Search by name or email" aria-label="Search by name or email" />
            {cohorts.length > 1 && <select name="cohort" defaultValue={one(params.cohort)} aria-label="Cohort"><option value="">All cohorts</option>{cohorts.map(c => <option key={String(c._id)} value={String(c._id)}>{c.name}</option>)}</select>}
            <select name="status" defaultValue={one(params.status)} aria-label="Account status"><option value="">Any account</option><option value="ACTIVE">Active</option><option value="INACTIVE">Deactivated</option></select>
          </Filters>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Name</th><th>Cohort</th><th>Account</th><th>LeetCode</th>{admin && <th />}</tr></thead>
              <tbody>
                {students.map(p => (
                  <tr key={String(p._id)}>
                    <td><strong><Link className="row-link" href={`/students/${p._id}`}>{p.name}</Link></strong><br /><span className="metric-note">{p.email}</span></td>
                    <td>{p.cohortId?.name ? <Link className="row-link" href={`/cohorts/${p.cohortId._id}`}>{p.cohortId.name}</Link> : <span className="metric-note">Not in a cohort</span>}</td>
                    <td><span className={`pill ${p.status === "ACTIVE" ? "" : "grey"}`}>{p.status.toLowerCase()}</span></td>
                    <td>
                      {p.leetcodeUsername || "Not connected"}
                      {p.leetcodeUsername && <span className="metric-note" style={{ display: "block" }}>{p.leetcode?.error ? p.leetcode.error : p.leetcode?.syncedAt ? `${p.leetcode.easy ?? 0} easy · ${p.leetcode.medium ?? 0} medium · ${p.leetcode.hard ?? 0} hard` : "Not synced yet"}</span>}
                    </td>
                    {admin && <td><EditPerson person={p} cohorts={cohorts} link /></td>}
                  </tr>
                ))}
                {students.length === 0 && <tr><td colSpan={admin ? 5 : 4} className="empty">{filtered ? "No one matches these filters." : "No students yet. Share a cohort's join code to let them in."}</td></tr>}
              </tbody>
            </table>
          </div>
          <Pager path="/students" params={params} page={page} total={total} noun="students" />
        </div>
      </div>
    </>
  );
}
