import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { MarkAttendance } from "@/components/mark-attendance";
import { QrScanner } from "@/components/qr-scanner";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function Attend({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const me = await currentUser();
  if (!me) redirect("/login");
  const { token } = await searchParams;
  return (
    <>
      <PageHeader title="Check in" subtitle="Mark yourself present at the session you are in" />
      {me.role !== "STUDENT" ? (
        <div className="panel empty"><h2>Only students check in</h2><p>Open a session from the calendar to show its attendance code.</p></div>
      ) : !token ? (
        <QrScanner />
      ) : (
        <MarkAttendance token={token} />
      )}
    </>
  );
}
