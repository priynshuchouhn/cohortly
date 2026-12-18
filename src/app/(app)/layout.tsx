import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { format } from "date-fns";
import { Logo } from "@/components/logo";
import { JoinCohort } from "@/components/join-cohort";
import { pendingJoin } from "@/lib/join";
import { AppShell } from "@/components/app-shell";
import { connectDb } from "@/lib/db";
import { unreadMessages } from "@/lib/messages";
import { Notification, Submission } from "@/lib/models";
import { REVIEWABLE, submissionScope } from "@/lib/services";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/change-password");
  // A student who is not in a cohort yet sees only the join screen, whichever page they asked for.
  if (user.role === "STUDENT" && !user.cohortId) {
    const pending = await pendingJoin(user.id);
    return (
      <main className="join-gate">
        <div className="join-gate-card">
          <div className="brand"><Logo />Cohortly</div>
          <h1>Join your cohort</h1>
          <p>Hi {user.name.split(" ")[0]}. Enter the join code your instructor shared. They will approve your request, and then everything opens up.</p>
          <JoinCohort waiting={pending && { cohort: pending.cohort, asked: format(new Date(pending.asked), "d MMM 'at' HH:mm") }} />
          <form action="/api/auth/logout" method="post" className="join-gate-out"><span>Signed in as {user.email}</span><button className="plain-button link">Sign out</button></form>
        </div>
      </main>
    );
  }
  await connectDb();
  const staff = user.role !== "STUDENT";
  const [unread, review, messages] = await Promise.all([
    Notification.countDocuments({ userId: user.id, readAt: null }),
    // Staff see how much is waiting for them right in the menu.
    staff ? submissionScope(user).then(scope => Submission.countDocuments({ ...scope, status: { $in: REVIEWABLE } })) : 0,
    unreadMessages(user),
  ]);
  return <AppShell user={user} counts={{ unread, review, messages }}>{children}</AppShell>;
}
