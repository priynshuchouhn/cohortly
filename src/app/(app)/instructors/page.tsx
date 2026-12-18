import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { AddPerson, EditPerson, type PersonRow } from "@/components/people-forms";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Cohort, User } from "@/lib/models";

export const dynamic = "force-dynamic";

export default async function Instructors() {
  const me = await currentUser();
  if (!me) redirect("/login");
  // Instructors do not manage each other; this list is the admin's.
  if (me.role !== "ADMIN") redirect("/dashboard");
  await connectDb();
  const [instructors, cohorts] = await Promise.all([
    User.find({ institutionId: me.institutionId, role: "INSTRUCTOR" }).select("-passwordHash").populate("cohortId", "name").sort({ name: 1 }).lean() as Promise<PersonRow[]>,
    Cohort.find({ institutionId: me.institutionId }).select("name instructorIds").sort({ startDate: -1 }).lean() as Promise<{ _id: unknown; name: string; instructorIds?: unknown[] }[]>,
  ]);
  const teaches = (p: PersonRow) => cohorts.filter(c => (c.instructorIds ?? []).map(String).includes(String(p._id)) || String(p.cohortId?._id) === String(c._id));
  return (
    <>
      <PageHeader title="Instructors" subtitle={`${instructors.length} in your institution`} action={<AddPerson role="INSTRUCTOR" cohorts={cohorts} />} />
      <div className="table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Cohorts</th><th>Account</th><th /></tr></thead>
          <tbody>
            {instructors.map(p => (
              <tr key={String(p._id)}>
                <td><strong><Link className="row-link" href={`/instructors/${p._id}`}>{p.name}</Link></strong><br /><span className="metric-note">{p.email}</span></td>
                <td>{teaches(p).length ? teaches(p).map((c, i) => <span key={String(c._id)}>{i > 0 && ", "}<Link className="row-link" href={`/cohorts/${c._id}`}>{c.name}</Link></span>) : <span className="metric-note">None yet</span>}</td>
                <td><span className={`pill ${p.status === "ACTIVE" ? "" : "grey"}`}>{p.status.toLowerCase()}</span></td>
                <td><EditPerson person={p} cohorts={cohorts} link /></td>
              </tr>
            ))}
            {instructors.length === 0 && <tr><td colSpan={4} className="empty">No instructors yet. Add one, then pick them when you create a cohort.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
