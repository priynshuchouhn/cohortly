import { PageHeader } from "@/components/page-header";
import { MarkAttendance } from "@/components/mark-attendance";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function Attend({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const me = (await currentUser())!;
  const { token } = await searchParams;
  return (
    <>
      <PageHeader title="Attendance" subtitle="Check in to your session" />
      {me.role !== "STUDENT" ? (
        <div className="panel empty"><h2>Only students check in</h2><p>Open a session from the calendar to show its attendance code.</p></div>
      ) : !token ? (
        <div className="panel empty"><h2>Scan the code in the room</h2><p>Point your phone camera at the QR code your instructor is showing.</p></div>
      ) : (
        <MarkAttendance token={token} />
      )}
    </>
  );
}
