import Link from "next/link";
import { Logo } from "@/components/logo";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { LoginForm } from "@/components/login-form";
import { googleConfig } from "@/lib/google";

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
          <h1>Every learner, moving with the cohort.</h1>
          <p>Plan DSA sessions, verify real progress, run attendance, and spot who needs support—without stitching together five different tools.</p>
        </div>
        <div className="login-proof"><span>Curriculum-led</span><span>Instructor verified</span><span>Built for institutions</span></div>
      </section>
      <section className="login-card">
        <div className="form-wrap">
          <h2>Welcome back</h2>
          <p>Use your institution account to continue.</p>
          {error && <div className="error" role="alert" style={{ marginBottom: 14 }}>{error}</div>}
          <LoginForm demo={demo} />
          {googleConfig() && (
            <>
              <div className="divider">or</div>
              {/* A full navigation to a route handler that redirects to Google, so not a client-side Link. */}
              <a className="button secondary google" href="/api/auth/google">Continue with Google</a>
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
