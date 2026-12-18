import { NextResponse } from "next/server";
import { authorizeCron } from "@/lib/cron";
import { route } from "@/lib/http";
import { runMaintenanceJobs } from "@/lib/jobs";

/** Closes ended sessions, records absences, and sends due reminders. */
export const POST = route(async req => {
  authorizeCron(req);
  return NextResponse.json(await runMaintenanceJobs());
});
