import { ThemeToggle } from "@/components/theme-toggle";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, BadgeCheck, KeyRound, UserPlus } from "lucide-react";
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
        <div className="hero-glow" aria-hidden="true" />
        <Link className="brand" href="/"><Logo inverse />Cohortly</Link>
        <div className="login-copy">
          <h1>Start learning <em>with your cohort.</em></h1>
          <p>Three short steps and you are in the room with everyone else.</p>
          <ol className="join-steps">
            <li><span><UserPlus aria-hidden="true" /></span><div><strong>Create your account</strong>Your name, an email address and a password.</div></li>
            <li><span><KeyRound aria-hidden="true" /></span><div><strong>Enter the join code</strong>Your instructor shares it in class or by message.<code aria-hidden="true">{"DSA7K2".split("").map((c, i) => <i key={i} style={{ "--i": i } as React.CSSProperties}>{c}</i>)}</code></div></li>
            <li><span><BadgeCheck aria-hidden="true" /></span><div><strong>Get approved</strong>Once your instructor says yes, your modules and sessions appear.</div></li>
          </ol>
        </div>
        <p className="login-foot">Instructor or administrator? Your college creates your account, so just <Link href="/login">sign in</Link>.</p>
      </section>
      <section className="login-card">
        <ThemeToggle />
        <div className="form-wrap">
          <Link className="login-back" href="/"><ArrowLeft aria-hidden="true" />Back to home</Link>
          <Link className="brand login-brand" href="/"><Logo />Cohortly</Link>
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
