import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/logo";
import { RegisterForm } from "@/components/register-form";
import { currentUser } from "@/lib/auth";
import { googleConfig } from "@/lib/google";
import { GoogleIcon } from "@/components/google-icon";

export const metadata: Metadata = { title: "Create an account — Cohortly" };
export const dynamic = "force-dynamic";

export default async function Register() {
  if (await currentUser()) redirect("/dashboard");
  return (
    <main className="login-page">
      <section className="login-art">
        <Link className="brand" href="/"><Logo inverse />Cohortly</Link>
        <div>
          <h1>Start learning with your cohort.</h1>
          <p>Create your account, then enter the join code your instructor shared. Once they approve it, you are in.</p>
        </div>
        <div className="login-proof"><span>1. Create account</span><span>2. Enter join code</span><span>3. Get approved</span></div>
      </section>
      <section className="login-card">
        <div className="form-wrap">
          <h2>Create an account</h2>
          <p>For students. Instructors are added by an admin.</p>
          <RegisterForm />
          {googleConfig() && (
            <>
              <div className="divider">or</div>
              {/* A full navigation to a route handler that redirects to Google, so not a client-side Link. */}
              <a className="button secondary google" href="/api/auth/google"><GoogleIcon />Continue with Google</a>
            </>
          )}
          <p className="login-join">Already have an account? <Link className="link" href="/login">Sign in</Link></p>
          <p className="login-legal">By creating an account you agree to the <Link className="link" href="/policies/terms">terms of use</Link> and <Link className="link" href="/policies/privacy">privacy policy</Link>.</p>
        </div>
      </section>
    </main>
  );
}
