import Link from "next/link";
import type { Metadata } from "next";
import { PolicyShell } from "@/components/policy-shell";

export const metadata: Metadata = { title: "Privacy policy — Cohortly", description: "What Cohortly keeps about you, who can see it and the choices you have." };

export default function PrivacyPage() {
  return (
    <PolicyShell slug="privacy">
        <p>Cohortly is run by your institution for its own cohorts. It is used to teach, to review work and to notice who needs support. Your information is not sold and is not used for advertising.</p>

        <h2>What we keep</h2>
        <ul>
          <li><strong>Account details:</strong> your name, email address, role and cohort, set by your institution. Your password is stored only in a scrambled (hashed) form that nobody can read.</li>
          <li><strong>Profile details you choose to add:</strong> a short bio, phone number, and LeetCode, GitHub or LinkedIn links.</li>
          <li><strong>Learning records:</strong> attendance, submissions (code, links, written answers and spoken explanations), quiz answers, marks and feedback, hints you reveal, your mistake journal, revision history and weekly check-ins.</li>
          <li><strong>What you post:</strong> doubts, discussion replies, announcements and feedback you give to classmates.</li>
          <li><strong>Activity:</strong> when you sign in and when you open a module, note, video, practice question or problem.</li>
          <li><strong>Public LeetCode statistics,</strong> only if you add your LeetCode username.</li>
        </ul>

        <h2>Who can see it</h2>
        <ul>
          <li><strong>Instructors of your cohort and administrators</strong> can see your learning records and your activity. This is how they decide who to help and when.</li>
          <li><strong>Classmates in your cohort</strong> can see your name, your place on the leaderboard, what you post in discussions and doubts, and the feedback you give them. They cannot see your marks, your mistake journal, your check-ins or your activity.</li>
          <li><strong>Peer reviewers</strong> can see the submission they have been asked to review.</li>
          <li>Nobody outside your institution is given access.</li>
        </ul>

        <h2>Services outside Cohortly</h2>
        <p>These are used only when the feature is switched on, and only for that purpose.</p>
        <ul>
          <li><strong>Email:</strong> notifications and password-reset links are sent through your institution&apos;s mail service. You can turn notification emails off in Settings.</li>
          <li><strong>Browser push notifications:</strong> delivered through your browser maker&apos;s push service if you allow them.</li>
          <li><strong>ntfy:</strong> if you set up phone notifications with ntfy, each notification&apos;s title and text is sent to your private ntfy channel. Anyone who has your channel ID can read them, so keep it to yourself.</li>
          <li><strong>YouTube:</strong> a lesson video is loaded from YouTube only after you press play.</li>
          <li><strong>Google sign-in:</strong> if your institution enables it and you use it, Google confirms your email address to us.</li>
          <li><strong>LeetCode and other links:</strong> opening a problem or a link takes you to that site, which has its own policies.</li>
        </ul>

        <h2>How long it is kept</h2>
        <p>Your records are kept while your cohort is running and for as long afterwards as your institution needs them for its academic records. Administrative actions are written to an audit log.</p>

        <h2>Your choices</h2>
        <ul>
          <li>Edit your name and profile details on your <Link className="link" href="/profile">profile</Link>.</li>
          <li>Turn email, push and ntfy notifications on or off in <Link className="link" href="/settings">Settings</Link>.</li>
          <li>Ask your instructor or administrator for a copy of your records, to correct something that is wrong, or to have your account removed.</li>
        </ul>
    </PolicyShell>
  );
}
