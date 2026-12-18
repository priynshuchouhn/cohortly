import Link from "next/link";
import { ResetForm } from "@/components/reset-forms";

export const dynamic = "force-dynamic";

export default async function ResetPassword({ searchParams }: { searchParams: Promise<{ token?: string; welcome?: string }> }) {
  const { token, welcome } = await searchParams;
  const valid = typeof token === "string" && /^[a-f0-9]{64}$/.test(token);
  return (
    <main className="login-card" style={{ minHeight: "100vh" }}>
      <div className="form-wrap">
        <h2>{welcome ? "Welcome. Choose your password" : "Choose a new password"}</h2>
        {valid
          ? <><p>{welcome ? "This is the password you will sign in with from now on." : "Changing your password signs you out everywhere else."}</p><ResetForm token={token} welcome={Boolean(welcome)} /></>
          : <div className="error" role="alert">This link is not valid. Ask for a new one.</div>}
        <p style={{ marginTop: 18 }}><Link className="link" href={valid ? "/login" : "/forgot-password"}>{valid ? "Back to sign in" : "Get a new link"}</Link></p>
      </div>
    </main>
  );
}
