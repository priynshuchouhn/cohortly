import { redirect } from "next/navigation";
import { Lock, MessagesSquare } from "lucide-react";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Nothing is open yet: the list on the left is the page. */
export default async function MessagesPage() {
  const me = await currentUser();
  if (!me) redirect("/login");
  return (
    <div className="chat-pick">
      <span className="checkin-badge" aria-hidden="true"><MessagesSquare /></span>
      <h2>Pick a conversation</h2>
      <p>{me.role === "STUDENT" ? "Choose an instructor on the left to read or write a message." : "Choose a student on the left to read or write a message."}</p>
      <p className="chat-private"><Lock size={14} aria-hidden="true" />Only the two of you can read a conversation.</p>
    </div>
  );
}
