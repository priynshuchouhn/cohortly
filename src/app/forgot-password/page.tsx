import { ThemeToggle } from "@/components/theme-toggle";
import Link from "next/link";
import { MailQuestion } from "lucide-react";
import { Logo } from "@/components/logo";
import { ForgotForm } from "@/components/reset-forms";

export default function ForgotPassword() {
  return (
    <main className="login-card auth-solo" style={{ minHeight: "100vh" }}>
      <ThemeToggle />
      <div className="form-wrap">
        <Link className="brand auth-brand" href="/"><Logo />Cohortly</Link>
        <span className="checkin-badge auth-badge" aria-hidden="true"><MailQuestion /></span>
        <h2>Forgot your password?</h2>
        <p>Enter the email address you sign in with and we will send you a link to choose a new one.</p>
        <ForgotForm />
        <p style={{ marginTop: 18 }}><Link className="link" href="/login">Back to sign in</Link></p>
      </div>
    </main>
  );
}
