import type { Metadata } from "next";
import { PolicyShell } from "@/components/policy-shell";

export const metadata: Metadata = { title: "Code of conduct — Cohortly", description: "Academic honesty and how we treat each other in the cohort." };

export default function CodeOfConductPage() {
  return (
    <PolicyShell slug="code-of-conduct">
        <h2>Academic honesty</h2>
        <ul>
          <li>Submit your own work. Discussing an approach is encouraged; copying a solution is not.</li>
          <li>Say so when you had help, from a classmate, a website or an AI tool.</li>
          <li>Mark a problem as solved only when you solved it. Rate your confidence honestly; it is there to help you, not to grade you.</li>
          <li>Check in only when you are in the session. Scanning for someone else, or sharing a code, is not allowed.</li>
          <li>In discussions, share ideas and hints rather than complete solutions.</li>
        </ul>
        <h2>Respect</h2>
        <ul>
          <li>Be kind and specific in peer reviews and mock-interview feedback. Comment on the work, not the person.</li>
          <li>No harassment, insults or discrimination, in any form.</li>
          <li>Do not post anyone&apos;s personal information, including your own, in discussions.</li>
        </ul>
        <p>If something is wrong, tell your instructor or an administrator. Reports are handled by your institution under its own rules.</p>
    </PolicyShell>
  );
}
