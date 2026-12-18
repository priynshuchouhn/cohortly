import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { AppShell } from "@/components/app-shell";
import { connectDb } from "@/lib/db";
import { Notification, Submission } from "@/lib/models";
import { REVIEWABLE, submissionScope } from "@/lib/services";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/change-password");
  await connectDb();
  const staff = user.role !== "STUDENT";
  const [unread, review] = await Promise.all([
    Notification.countDocuments({ userId: user.id, readAt: null }),
    // Staff see how much is waiting for them right in the menu.
    staff ? submissionScope(user).then(scope => Submission.countDocuments({ ...scope, status: { $in: REVIEWABLE } })) : 0,
  ]);
  return <AppShell user={user} counts={{ unread, review }}>{children}</AppShell>;
}
