import type { Metadata } from "next";
import { PolicyShell } from "@/components/policy-shell";

export const metadata: Metadata = { title: "Terms of use — Cohortly", description: "The rules for using your Cohortly account." };

export default function TermsPage() {
  return (
    <PolicyShell slug="terms">
        <ul>
          <li><strong>Your account is yours alone.</strong> It is created by your institution. Do not share your password or let someone else use your account.</li>
          <li><strong>Use it for the program.</strong> Cohortly is for the courses your institution runs on it, not for unrelated or commercial use.</li>
          <li><strong>Your work stays yours.</strong> By submitting it you allow your instructors, and classmates assigned to review it, to read and comment on it.</li>
          <li><strong>Course material belongs to its authors.</strong> Notes, videos and questions are for your own study. Do not repost them outside the cohort without permission.</li>
          <li><strong>Do not interfere with the service.</strong> No attempts to access other people&apos;s data, to bypass limits, or to disrupt the service for others.</li>
          <li><strong>Marks and feedback are guidance.</strong> How they count towards any formal result is decided by your institution, not by Cohortly.</li>
          <li><strong>Availability.</strong> The service is provided as it is. It may be unavailable at times, so do not leave submissions to the last minute.</li>
          <li><strong>Access can be withdrawn.</strong> Your institution may suspend or remove an account that breaks these terms or the code of conduct.</li>
        </ul>
    </PolicyShell>
  );
}
