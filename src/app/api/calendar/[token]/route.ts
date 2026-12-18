import { NextRequest } from "next/server";
import { calendarFeed } from "@/lib/calendar";

/** The subscribable feed. The unguessable token in the path is the only credential, as calendar apps cannot sign in. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  try {
    const origin = (process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin).replace(/\/$/, "");
    const feed = await calendarFeed((await ctx.params).token.replace(/\.ics$/, ""), origin);
    if (!feed) return new Response("Not found", { status: 404 });
    return new Response(feed, { headers: { "content-type": "text/calendar; charset=utf-8", "cache-control": "private, max-age=300" } });
  } catch (error) {
    console.error(error);
    return new Response("Calendar unavailable", { status: 500 });
  }
}
