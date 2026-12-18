import Link from "next/link";
import { ForgotForm } from "@/components/reset-forms";

export default function ForgotPassword() {
  return (
    <main className="login-card" style={{ minHeight: "100vh" }}>
      <div className="form-wrap">
        <h2>Forgot your password?</h2>
        <p>Enter the email address you sign in with and we will send you a link to choose a new one.</p>
        <ForgotForm />
        <p style={{ marginTop: 18 }}><Link className="link" href="/login">Back to sign in</Link></p>
      </div>
    </main>
  );
}
