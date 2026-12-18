import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route, routeId, type IdContext } from "@/lib/http";
import { thread } from "@/lib/messages";

/** One conversation, by the other person's id. Reading it marks their notes as read. */
export const GET = route<IdContext>(async (req, ctx) => NextResponse.json(await thread(await requireUser(req), await routeId(ctx), new URL(req.url).searchParams.get("since")), { headers: { "cache-control": "no-store" } }));
