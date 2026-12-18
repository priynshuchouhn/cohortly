import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { AppShell } from "@/components/app-shell";
import { connectDb } from "@/lib/db";
import { Notification } from "@/lib/models";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/change-password");
  await connectDb();
  const unread = await Notification.countDocuments({ userId: user.id, readAt: null });
  return <AppShell user={user} unread={unread}>{children}</AppShell>;
}
