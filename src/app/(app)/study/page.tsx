import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { StudyRoom } from "@/components/study-room";
import { currentUser } from "@/lib/auth";
import { studyPicks, studyRoom } from "@/lib/study";

export const dynamic = "force-dynamic";

export default async function StudyPage() {
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role !== "STUDENT") redirect("/dashboard");
  const [room, picks] = await Promise.all([studyRoom(me), studyPicks(me)]);
  return (
    <>
      <PageHeader title="Study room" subtitle="Plan your own study, work in timed focus blocks, and see how many classmates are studying right now." />
      <StudyRoom initial={room} picks={picks} />
    </>
  );
}
