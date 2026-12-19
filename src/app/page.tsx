import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { ArrowRight, BookOpen, ChartNoAxesCombined, Check, ChevronDown, CircleCheck, ClipboardCheck, Flame, GraduationCap, Handshake, Lightbulb, ListChecks, MessageCircleQuestion, MessageSquareText, QrCode, RotateCcw, ShieldCheck, Sparkles, Users } from "lucide-react";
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

const REPLACES = ["Attendance sheets", "Marks spreadsheets", "Group-chat reminders", "Folders of links", "Quiz forms", "Review notes in email", "Mock interview pairing", "Deadline trackers"];

const NUMBERS = [
  { value: "15s", label: "How often the attendance code changes unless you set it otherwise, so a photo of it is no use." },
  { value: "3 · 7 · 21", label: "Days after solving a problem that it returns to be solved again from memory." },
  { value: "3", label: "Hints on a problem, opened one at a time, so nobody jumps straight to the answer." },
  { value: "1", label: "Sign-in for sessions, practice, review and progress." },
];

const FAQ = [
  { q: "How do students join a cohort?", a: "A student creates an account and types the join code their instructor shared. The instructor or an administrator approves the request, and the student is in." },
  { q: "Do students need to install anything to mark attendance?", a: "No. They scan the code on the instructor's screen with their phone camera while signed in. Cohortly can also be added to the phone's home screen and opened like an app." },
  { q: "Can one college run more than one course?", a: "Yes. Each course has its own modules, daily problems, rubric and level names, and each cohort studies one course." },
  { q: "Who reviews a student's solution?", a: "An instructor does, and when an assignment asks for it a classmate reads it first. Marks follow a rubric everyone can see, and comments can point at exact lines." },
  { q: "What happens when a student misses a class?", a: "They can ask to be excused and give a reason. The instructor approves or declines, and attendance figures follow that decision." },
  { q: "Is our institution's data kept apart from others?", a: "Yes. Each institution only ever sees its own people, cohorts and work, and changes staff make are written to an audit log. The privacy policy has the details." },
];

const delay = (i: number) => ({ "--i": i }) as React.CSSProperties;

export default async function Home() {
  if (await currentUser()) redirect("/dashboard");
  return (
    <div className="site landing">
      <a className="skip-link" href="#main">Skip to content</a>
      <SiteHeader />
      <main id="main">
        <section className="hero">
          <div className="hero-glow" aria-hidden="true" />
          <div className="site-wrap hero-grid">
            <div className="hero-copy">
              <span className="hero-tag"><Sparkles aria-hidden="true" />Built for college cohorts</span>
              <h1>Every learner, moving <em>with the cohort.</em></h1>
              <p>Cohortly brings sessions, attendance, practice, code review and progress into one place, so instructors can teach and students always know what to do next.</p>
              <div className="hero-actions">
                <Link className="button" href="/login">Sign in<ArrowRight aria-hidden="true" /></Link>
                <Link className="button secondary" href="#features">See what it does</Link>
              </div>
              <p className="hero-note">New student? <Link className="link" href="/register">Create an account</Link>, then join with the code from your instructor.</p>
            </div>
            <div className="hero-preview" aria-hidden="true">
              <div className="preview-toast"><span><Check /></span><div><strong>Marked present</strong><small>Arrays warm-up · just now</small></div></div>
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

        <section className="replaces" aria-label="What Cohortly replaces">
          <p>One sign-in instead of</p>
          <div className="marquee">
            {/* The list runs twice so the loop has no seam; the copy is hidden from screen readers. */}
            <ul>{REPLACES.map(r => <li key={r}>{r}</li>)}</ul>
            <ul aria-hidden="true">{REPLACES.map(r => <li key={r}>{r}</li>)}</ul>
          </div>
        </section>

        <section className="site-section" id="features" aria-labelledby="features-title">
          <div className="site-wrap">
            <div className="site-heading rise">
              <span className="eyebrow">Features</span>
              <h2 id="features-title">Everything a cohort needs, nothing to stitch together</h2>
              <p>One sign-in replaces the spreadsheet, the attendance sheet, the group chat and the folder of links.</p>
            </div>
            <div className="feature-grid rise-grid">
              {FEATURES.map(({ icon: Icon, title, text }, i) => (
                <article className="feature" key={title} style={delay(i % 3)}>
                  <span className="feature-icon"><Icon aria-hidden="true" /></span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="site-section alt" id="closer" aria-labelledby="closer-title">
          <div className="site-wrap">
            <div className="site-heading rise">
              <span className="eyebrow">A closer look</span>
              <h2 id="closer-title">Three moments in a cohort&apos;s week</h2>
              <p>The parts of teaching that usually live in someone&apos;s head or a spreadsheet.</p>
            </div>

            <div className="spot rise">
              <div className="spot-copy">
                <span className="spot-kicker"><QrCode aria-hidden="true" />In the room</span>
                <h3>The register takes itself</h3>
                <p>The instructor puts a code on the screen. It changes every few seconds, so it only works for people who are actually there. Students scan it and the roster fills in live.</p>
                <ul><li><CircleCheck aria-hidden="true" />Full-screen code for a projector</li><li><CircleCheck aria-hidden="true" />Late arrivals marked late, not absent</li><li><CircleCheck aria-hidden="true" />Students can ask to be excused, with a reason</li></ul>
              </div>
              <div className="spot-art art-attend" aria-hidden="true">
                <div className="qr-tile"><div className="qr-ring" /><QrCode /></div>
                <ul className="roster">
                  {["Kavya S.", "Rohan D.", "Meera I."].map((n, i) => <li key={n} style={delay(i)}><span className="avatar">{n[0]}</span>{n}<b><Check /></b></li>)}
                </ul>
              </div>
            </div>

            <div className="spot flip rise">
              <div className="spot-copy">
                <span className="spot-kicker"><MessageSquareText aria-hidden="true" />After class</span>
                <h3>Feedback on the exact line</h3>
                <p>A solution is read, not just run. The reviewer scores it against a rubric the student can see and leaves comments beside the lines they are about.</p>
                <ul><li><CircleCheck aria-hidden="true" />A classmate can review first</li><li><CircleCheck aria-hidden="true" />Changes requested, then resubmitted</li><li><CircleCheck aria-hidden="true" />A spoken explanation, if you ask for one</li></ul>
              </div>
              <div className="spot-art art-review" aria-hidden="true">
                <pre className="code"><span><i>1</i>def two_sum(nums, target):</span><span><i>2</i>    seen = {"{}"}</span><span className="hit"><i>3</i>    for i, n in enumerate(nums):</span><span><i>4</i>        if target - n in seen:</span><span><i>5</i>            return [seen[target - n], i]</span><span><i>6</i>        seen[n] = i</span></pre>
                <div className="comment"><span className="avatar">A</span><div><strong>Arjun · line 3</strong>One pass and a lookup. Say why this beats sorting first.</div></div>
                <div className="rubric">
                  {[["Correctness", 100], ["Complexity", 80], ["Clarity", 90]].map(([label, value], i) => <div key={label} style={delay(i)}><span>{label}</span><div className="track"><span style={{ width: `${value}%` }} /></div></div>)}
                </div>
              </div>
            </div>

            <div className="spot rise">
              <div className="spot-copy">
                <span className="spot-kicker"><RotateCcw aria-hidden="true" />Weeks later</span>
                <h3>Solved once is not learned</h3>
                <p>An approved problem comes back after 3, 7 and 21 days to be solved again from memory. When someone is stuck, hints open one at a time instead of the whole answer.</p>
                <ul><li><CircleCheck aria-hidden="true" />A personal mistake journal</li><li><CircleCheck aria-hidden="true" />A daily problem and streaks</li><li><CircleCheck aria-hidden="true" />Sheets of problems to tick through</li></ul>
              </div>
              <div className="spot-art art-revise" aria-hidden="true">
                <ol className="spaced">
                  {[["Solved", "Day 0"], ["Again", "Day 3"], ["Again", "Day 7"], ["From memory", "Day 21"]].map(([what, when], i) => <li key={when} style={delay(i)}><b>{i === 0 ? <Check /> : <RotateCcw />}</b><strong>{when}</strong><span>{what}</span></li>)}
                </ol>
                <div className="hint"><Lightbulb /><div><strong>Hint 1 of 3</strong>What do you need to remember about the numbers you have already seen?</div></div>
              </div>
            </div>
          </div>
        </section>

        <section className="numbers" aria-labelledby="numbers-title">
          <div className="site-wrap">
            <h2 id="numbers-title" className="sr-only">Cohortly in numbers</h2>
            <dl className="rise-grid">
              {NUMBERS.map((n, i) => <div key={n.value} style={delay(i)}><dt>{n.value}</dt><dd>{n.label}</dd></div>)}
            </dl>
          </div>
        </section>

        <section className="site-section" id="roles" aria-labelledby="roles-title">
          <div className="site-wrap">
            <div className="site-heading rise">
              <span className="eyebrow">Who it is for</span>
              <h2 id="roles-title">A different home for each role</h2>
              <p>Everyone sees the same cohort, from the side that matters to them.</p>
            </div>
            <div className="role-grid rise-grid">
              {ROLES.map(({ icon: Icon, title, points }, i) => (
                <article className="role" key={title} style={delay(i)}>
                  <h3><span className="feature-icon"><Icon aria-hidden="true" /></span>{title}</h3>
                  <ul>{points.map(p => <li key={p}><CircleCheck aria-hidden="true" />{p}</li>)}</ul>
                </article>
              ))}
            </div>
            <div className="extras rise">
              <span><MessageCircleQuestion aria-hidden="true" />Doubt queue</span>
              <span><Handshake aria-hidden="true" />Mock interviews</span>
              <span><ListChecks aria-hidden="true" />Timed quizzes</span>
              <span><BookOpen aria-hidden="true" />Notes and videos</span>
            </div>
          </div>
        </section>

        <section className="site-section alt" id="how" aria-labelledby="how-title">
          <div className="site-wrap">
            <div className="site-heading rise">
              <span className="eyebrow">How it works</span>
              <h2 id="how-title">Three steps, every week</h2>
              <p>The same loop runs from the first session of the program to the last.</p>
            </div>
            <ol className="steps rise-grid">
              {STEPS.map((s, i) => (
                <li key={s.title} style={delay(i)}><span className="step-number">{i + 1}</span><h3>{s.title}</h3><p>{s.text}</p></li>
              ))}
            </ol>
          </div>
        </section>

        <section className="site-section" id="faq" aria-labelledby="faq-title">
          <div className="site-wrap faq-wrap">
            <div className="site-heading rise">
              <span className="eyebrow">Questions</span>
              <h2 id="faq-title">Before you sign in</h2>
              <p>The things colleges and students ask first.</p>
            </div>
            <div className="faq rise">
              {FAQ.map(({ q, a }) => (
                <details key={q}><summary>{q}<ChevronDown aria-hidden="true" /></summary><p>{a}</p></details>
              ))}
            </div>
          </div>
        </section>

        <section className="site-cta" aria-labelledby="cta-title">
          <div className="site-wrap rise">
            <h2 id="cta-title">Ready for today&apos;s session?</h2>
            <p>Sign in with the account your institution gave you.</p>
            <div className="hero-actions">
              <Link className="button" href="/login">Sign in to Cohortly<ArrowRight aria-hidden="true" /></Link>
              <Link className="button ghost" href="/register">Create a student account</Link>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
