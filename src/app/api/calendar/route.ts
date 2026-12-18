import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { issueCalendarToken } from "@/lib/calendar";

/** Issues a fresh private calendar link. Any link issued earlier stops working. */
export const POST = route(async req => {
  const user = await requireUser(req);
  const token = await issueCalendarToken(user.id);
  const origin = (process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin).replace(/\/$/, "");
  return NextResponse.json({ url: `${origin}/api/calendar/${token}` });
});
