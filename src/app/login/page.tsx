import Link from "next/link";
import { Check } from "lucide-react";
import { Logo } from "@/components/logo";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { LoginForm } from "@/components/login-form";
import { googleConfig } from "@/lib/google";
import { GoogleIcon } from "@/components/google-icon";

const ERRORS: Record<string, string> = {
  google_unavailable: "Google sign-in is not set up for this workspace.",
  google_failed: "Google sign-in did not complete. Try again.",
  google_no_account: "No Cohortly account uses that Google address. Ask your institution to add you.",
};

export const dynamic = "force-dynamic";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const error = ERRORS[(await searchParams).error ?? ""];
  if (await currentUser()) redirect("/dashboard");
  // Seeded credentials are a development convenience and never shown in a production build.
  const demo = process.env.NODE_ENV !== "production";
  return (
    <main className="login-page">
      <section className="login-art">
        <Link className="brand" href="/"><Logo inverse />Cohortly</Link>
        <div>
          <h1>Your cohort, in one place.</h1>
          <ul className="login-points">
            <li><Check size={18} aria-hidden="true" />See what to work on today, and what is due next.</li>
            <li><Check size={18} aria-hidden="true" />Check in to class by scanning the code in the room.</li>
            <li><Check size={18} aria-hidden="true" />Get your instructor&apos;s feedback on every solution.</li>
          </ul>
        </div>
        <p className="login-foot">Have a join code from your instructor? <Link href="/register">Create an account</Link> first.</p>
      </section>
      <section className="login-card">
        <div className="form-wrap">
          <h2>Sign in</h2>
          <p>Use the email address your college added, or the one you registered with.</p>
          {error && <div className="error" role="alert" style={{ marginBottom: 14 }}>{error}</div>}
          <LoginForm demo={demo} />
          {googleConfig() && (
            <>
              <div className="divider">or</div>
              {/* A full navigation to a route handler that redirects to Google, so not a client-side Link. */}
              <a className="button secondary google" href="/api/auth/google"><GoogleIcon />Continue with Google</a>
            </>
          )}
          <p className="login-join">New here? <Link className="link" href="/register">Create an account</Link></p>
          <p className="login-legal">By signing in you agree to the <Link className="link" href="/policies/terms">terms of use</Link> and <Link className="link" href="/policies/privacy">privacy policy</Link>.</p>
          {demo && (
            <div className="demo-box">
              <strong>Seeded demo</strong><br />Admin: admin@cohortly.dev<br />Instructor: instructor@cohortly.dev<br />Student: student@cohortly.dev<br />Password: Cohortly@123
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
