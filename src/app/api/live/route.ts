import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { latestNotice, menuCounts } from "@/lib/counts";
import { route } from "@/lib/http";

/** Polled by an open page every few seconds so the bell and menu counts stay current. */
export const GET = route(async req => {
  const user = await requireUser(req);
  const [counts, latest] = await Promise.all([menuCounts(user), latestNotice(user)]);
  return NextResponse.json({ ...counts, latest }, { headers: { "cache-control": "no-store" } });
});
