import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { PasswordForm } from "@/components/password-form";

export const dynamic = "force-dynamic";

export default async function ChangePassword() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return (
    <main className="login-card" style={{ minHeight: "100vh" }}>
      <div className="form-wrap">
        <h2>{user.mustChangePassword ? "Set your password" : "Change password"}</h2>
        <p>
          {user.mustChangePassword
            ? "You signed in with a temporary password. Choose your own to continue."
            : "Changing your password signs you out everywhere else."}
        </p>
        <PasswordForm />
        {user.mustChangePassword ? (
          <form action="/api/auth/logout" method="post" style={{ marginTop: 18 }}>
            <button className="plain-button link">Sign out instead</button>
          </form>
        ) : (
          <p style={{ marginTop: 18 }}><Link className="link" href="/dashboard">Back to dashboard</Link></p>
        )}
      </div>
    </main>
  );
}
