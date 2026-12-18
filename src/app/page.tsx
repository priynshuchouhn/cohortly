import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { ArrowRight, BookOpen, ChartNoAxesCombined, CircleCheck, ClipboardCheck, Flame, GraduationCap, Handshake, ListChecks, MessageCircleQuestion, QrCode, RotateCcw, ShieldCheck, Users } from "lucide-react";
import { currentUser } from "@/lib/auth";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";

export const metadata: Metadata = {
  title: "Cohortly — cohort learning, organised",
  description: "Sessions, attendance, practice, code review and progress for a college cohort, in one place.",
};

const FEATURES = [
  { icon: BookOpen, title: "A curriculum that unlocks", text: "Modules open in order. Each has notes, videos, practice questions and the assignments that prove it was understood." },
  { icon: QrCode, title: "Attendance in seconds", text: "The instructor shows a code that changes every few seconds. Students scan it from their phone and are marked present." },
  { icon: ClipboardCheck, title: "Real review, not just a tick", text: "Solutions are read by an instructor or a classmate and scored against a rubric, with comments on the exact lines." },
  { icon: RotateCcw, title: "Revision that sticks", text: "Solved problems come back after 3, 7 and 21 days to be solved again from memory. Hints are there when someone is stuck." },
  { icon: Flame, title: "Small wins every day", text: "A daily problem, streaks, levels and badges give students a reason to open the app when no deadline is due." },
  { icon: ChartNoAxesCombined, title: "See who needs help early", text: "Attendance, deadlines, activity and a weekly check-in are combined into one clear list of students to talk to." },
];

const ROLES = [
  { icon: GraduationCap, title: "Students", points: ["One list of what to do next", "Hints, revision and a mistake journal", "Ask doubts and practise mock interviews", "Progress, rank and badges"] },
  { icon: Users, title: "Instructors", points: ["Plan sessions and take attendance", "Set assignments, quizzes and hints", "A review queue with a shared rubric", "Per-student timeline and habits"] },
  { icon: ShieldCheck, title: "Administrators", points: ["Courses, cohorts and people in one place", "Compare cohorts side by side", "Exports and a full audit log", "Institution-wide settings and rubric"] },
];

const STEPS = [
  { title: "Set up the cohort", text: "An administrator adds the course, the cohort and its people. Everyone gets an invite to sign in." },
  { title: "Teach and practise", text: "Instructors run sessions and publish work. Students attend, solve, submit and ask doubts." },
  { title: "Review and adjust", text: "Reviews, quiz results and the weekly check-in show what landed, so the next session can fix what did not." },
];

export default async function Home() {
  if (await currentUser()) redirect("/dashboard");
  return (
    <div className="site">
      <a className="skip-link" href="#main">Skip to content</a>
      <SiteHeader />
      <main id="main">
        <section className="hero">
          <div className="site-wrap hero-grid">
            <div className="hero-copy">
              <span className="hero-tag">Built for college cohorts</span>
              <h1>Every learner, moving with the cohort.</h1>
              <p>Cohortly brings sessions, attendance, practice, code review and progress into one place, so instructors can teach and students always know what to do next.</p>
              <div className="hero-actions">
                <Link className="button" href="/login">Sign in<ArrowRight aria-hidden="true" /></Link>
                <Link className="button secondary" href="#features">See what it does</Link>
              </div>
              <p className="hero-note">New student? <Link className="link" href="/register">Create an account</Link>, then join with the code from your instructor.</p>
            </div>
            <div className="hero-preview" aria-hidden="true">
              <div className="preview-card">
                <div className="preview-head"><strong>Do next</strong><span>Today</span></div>
                <div className="preview-row urgent"><span className="preview-icon"><QrCode /></span><div><strong>Check in to Arrays warm-up</strong><span>Happening now in Lab 3</span></div></div>
                <div className="preview-row"><span className="preview-icon"><ListChecks /></span><div><strong>Array foundations: 1 problem to solve</strong><span>Due in 5 days</span></div></div>
                <div className="preview-row"><span className="preview-icon"><RotateCcw /></span><div><strong>1 problem to revise from memory</strong><span>Solved a week ago</span></div></div>
              </div>
              <div className="preview-stats">
                <div><span>Attendance</span><strong>92%</strong><div className="track"><span style={{ width: "92%" }} /></div></div>
                <div><span>Streak</span><strong>3 weeks</strong><div className="track"><span style={{ width: "60%" }} /></div></div>
              </div>
            </div>
          </div>
        </section>

        <section className="site-section" id="features" aria-labelledby="features-title">
          <div className="site-wrap">
            <div className="site-heading">
              <h2 id="features-title">Everything a cohort needs, nothing to stitch together</h2>
              <p>One sign-in replaces the spreadsheet, the attendance sheet, the group chat and the folder of links.</p>
            </div>
            <div className="feature-grid">
              {FEATURES.map(({ icon: Icon, title, text }) => (
                <article className="feature" key={title}>
                  <span className="feature-icon"><Icon aria-hidden="true" /></span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="site-section alt" id="roles" aria-labelledby="roles-title">
          <div className="site-wrap">
            <div className="site-heading">
              <h2 id="roles-title">A different home for each role</h2>
              <p>Everyone sees the same cohort, from the side that matters to them.</p>
            </div>
            <div className="role-grid">
              {ROLES.map(({ icon: Icon, title, points }) => (
                <article className="role" key={title}>
                  <h3><Icon aria-hidden="true" />{title}</h3>
                  <ul>{points.map(p => <li key={p}><CircleCheck aria-hidden="true" />{p}</li>)}</ul>
                </article>
              ))}
            </div>
            <div className="extras">
              <span><MessageCircleQuestion aria-hidden="true" />Doubt queue</span>
              <span><Handshake aria-hidden="true" />Mock interviews</span>
              <span><ListChecks aria-hidden="true" />Timed quizzes</span>
              <span><BookOpen aria-hidden="true" />Notes and videos</span>
            </div>
          </div>
        </section>

        <section className="site-section" id="how" aria-labelledby="how-title">
          <div className="site-wrap">
            <div className="site-heading">
              <h2 id="how-title">How it works</h2>
              <p>Three steps, repeated every week of the program.</p>
            </div>
            <ol className="steps">
              {STEPS.map((s, i) => (
                <li key={s.title}><span className="step-number">{i + 1}</span><h3>{s.title}</h3><p>{s.text}</p></li>
              ))}
            </ol>
          </div>
        </section>

        <section className="site-cta" aria-labelledby="cta-title">
          <div className="site-wrap">
            <h2 id="cta-title">Ready for today&apos;s session?</h2>
            <p>Sign in with the account your institution gave you.</p>
            <Link className="button" href="/login">Sign in to Cohortly<ArrowRight aria-hidden="true" /></Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
