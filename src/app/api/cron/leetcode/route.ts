import { NextResponse } from "next/server";
import { authorizeCron } from "@/lib/cron";
import { route } from "@/lib/http";
import { runLeetcodeJob } from "@/lib/jobs";

/** Refreshes public LeetCode data for connected student accounts. */
export const POST = route(async req => {
  authorizeCron(req);
  return NextResponse.json(await runLeetcodeJob());
});
