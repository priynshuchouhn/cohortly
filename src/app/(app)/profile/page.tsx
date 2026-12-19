import Link from "next/link";
import { redirect } from "next/navigation";
import { format } from "date-fns";
import { Award, BookOpen, CalendarDays, ExternalLink, IdCard, KeyRound, Mail, Settings, ShieldCheck, TrendingUp, UserPen, Users } from "lucide-react";
import { ApiForm } from "@/components/api-form";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Cohort, User } from "@/lib/models";
import { courseFor } from "@/lib/courses";
import { studentProgress } from "@/lib/engage";

export const dynamic = "force-dynamic";

const ROLE = { ADMIN: "Administrator", INSTRUCTOR: "Instructor", STUDENT: "Student" } as const;

export default async function ProfilePage() {
  const me = await currentUser();
  if (!me) redirect("/login");
  await connectDb();
  const student = me.role === "STUDENT";
  const account = await User.findById(me.id).lean();
  if (!account) redirect("/login");
  const [cohort, progress] = await Promise.all([
    account.cohortId ? Cohort.findById(account.cohortId).select("name").lean() : null,
    student ? studentProgress(me.institutionId, me.id) : null,
  ]);
  const course = account.cohortId ? await courseFor(me.institutionId, String(account.cohortId)) : null;
  const level = progress?.summary.level;
  const initials = account.name.split(/\s+/).map((part: string) => part[0]).slice(0, 2).join("").toUpperCase();
  const links = [
    account.role === "STUDENT" && account.leetcodeUsername && { label: "LeetCode", href: `https://leetcode.com/u/${account.leetcodeUsername}/` },
    account.github && { label: "GitHub", href: account.github },
    account.linkedin && { label: "LinkedIn", href: account.linkedin },
  ].filter(Boolean) as { label: string; href: string }[];

  return (
    <div className="dash module-page profile-page">
      <header className="module-hero">
        <div className="dash-glow" aria-hidden="true" />
        <div className="module-hero-main">
          <div className="module-hero-title">
            <span className="module-num hero-avatar" aria-hidden="true">{initials}</span>
            <div>
              <span className="session-status">{ROLE[me.role]}</span>
              <h1>{account.name}</h1>
            </div>
          </div>
          {account.bio && <p className="profile-bio">{account.bio}</p>}
          <ul className="dash-chips">
            <li><Mail aria-hidden="true" />{account.email}</li>
            {cohort && <li><Users aria-hidden="true" />{cohort.name}</li>}
            {course && <li><BookOpen aria-hidden="true" />{course.name}</li>}
            {account.enrollmentDate && <li><CalendarDays aria-hidden="true" />Joined {format(new Date(account.enrollmentDate), "d MMM yyyy")}</li>}
          </ul>
        </div>
        {links.length > 0 && (
          <div className="dash-actions profile-links">
            {links.map(l => <a key={l.label} className="button ghost" href={l.href} target="_blank" rel="noreferrer">{l.label}<ExternalLink aria-hidden="true" /></a>)}
          </div>
        )}
      </header>
      <div className="detail-grid profile-grid">
        <div className="stack">
          <section className="panel">
            <div className="panel-head"><h2><span className="head-icon"><UserPen aria-hidden="true" /></span>Edit profile</h2></div>
            <ApiForm action="/api/account" method="PATCH" submitLabel="Save profile" success="Profile saved">
              <label className="field"><span>Full name<b className="req" aria-hidden="true">*</b></span><input name="name" required minLength={2} maxLength={80} defaultValue={account.name} autoComplete="name" /></label>
              <label className="field">About you<span className="optional">one or two lines</span><textarea name="bio" rows={3} maxLength={300} defaultValue={account.bio ?? ""} data-empty="null" /></label>
              <label className="field">Phone<input name="phone" type="tel" maxLength={20} defaultValue={account.phone ?? ""} autoComplete="tel" data-empty="null" /></label>
              {account.role === "STUDENT" && <label className="field">LeetCode username<input name="leetcodeUsername" maxLength={40} defaultValue={account.leetcodeUsername ?? ""} data-empty="null" /></label>}
              {account.role !== "STUDENT" && <label className="field">Meeting link<span className="optional">Your Google Meet, Zoom or Teams room. Students who book office hours with you get a Join button that opens it.</span><input name="meetLink" type="url" maxLength={300} placeholder="https://meet.google.com/abc-defg-hij" defaultValue={account.meetLink ?? ""} data-empty="null" /></label>}
              <label className="field">GitHub link<input name="github" type="url" placeholder="https://github.com/username" defaultValue={account.github ?? ""} data-empty="null" /></label>
              <label className="field">LinkedIn link<input name="linkedin" type="url" placeholder="https://www.linkedin.com/in/username" defaultValue={account.linkedin ?? ""} data-empty="null" /></label>
            </ApiForm>
          </section>
        </div>
        <div className="stack">
          <section className="panel">
            <div className="panel-head"><h2><span className="head-icon"><IdCard aria-hidden="true" /></span>Account</h2></div>
            <dl className="kv account-kv">
              <dt>Email</dt><dd>{account.email}</dd>
              <dt>Role</dt><dd>{ROLE[me.role]}</dd>
              {cohort && <><dt>Cohort</dt><dd>{cohort.name}</dd></>}
              {course && <><dt>Course</dt><dd>{course.name}</dd></>}
              {account.enrollmentDate && <><dt>Joined</dt><dd>{format(new Date(account.enrollmentDate), "d MMM yyyy")}</dd></>}
            </dl>
            <p className="notice managed-note"><ShieldCheck aria-hidden="true" /><span>Email, role and cohort are managed by your {student ? "instructor" : "administrator"}.</span></p>
            <div className="profile-actions">
              <Link className="button secondary small" href="/change-password"><KeyRound aria-hidden="true" />Change password</Link>
              <Link className="button secondary small" href="/settings"><Settings aria-hidden="true" />Notification settings</Link>
            </div>
            <p className="metric-note" style={{ margin: "12px 0 0" }}><Link className="link" href="/policies">Privacy and policies</Link></p>
          </section>
          {level && progress && (
            <section className="panel">
              <div className="panel-head"><h2><span className="head-icon"><TrendingUp aria-hidden="true" /></span>Progress</h2><Link className="link" href="/progress">See all</Link></div>
              <div className="level-card" style={{ boxShadow: "none", border: 0, padding: 0 }}>
                <div className="level-badge"><span><span className="optional">Level</span>{level.number}</span></div>
                <div className="level-body">
                  <strong>{level.name}</strong>
                  <div className="track" role="progressbar" aria-valuenow={Math.round(level.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Progress to the next level"><span style={{ width: `${Math.round(level.progress * 100)}%` }} /></div>
                  <div className="progress-meta"><span>{level.xp} XP</span><span>{level.next ? `${level.next - level.xp} XP to ${level.nextName}` : "Top level reached"}</span></div>
                </div>
              </div>
              {progress.badges.length > 0 && (
                <div className="badges" style={{ marginTop: 14 }}>
                  {progress.badges.map((b: { key: string; label: string }) => <span className="badge-chip" key={b.key}><Award aria-hidden="true" />{b.label}</span>)}
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
