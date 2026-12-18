import { notFound, redirect } from "next/navigation";
import { Conversation } from "@/components/conversation";
import { currentUser } from "@/lib/auth";
import { HttpError } from "@/lib/http";
import { thread } from "@/lib/messages";

export const dynamic = "force-dynamic";

export default async function ThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me) redirect("/login");
  const { id } = await params;
  const talk = await thread(me, id).catch(error => { if (error instanceof HttpError) notFound(); throw error; });
  // Keyed by person so switching conversations starts from that person's notes.
  return <Conversation key={talk.other.id} other={{ id: talk.other.id, name: talk.other.name, note: talk.other.note }} initial={talk.notes} marks={talk.marks} />;
}
