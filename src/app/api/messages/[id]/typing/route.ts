import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route, routeId, type IdContext } from "@/lib/http";
import { setTyping } from "@/lib/messages";

/** Sent every few seconds while someone is writing, so the other side can show "typing". */
export const POST = route<IdContext>(async (req, ctx) => NextResponse.json(await setTyping(await requireUser(req), await routeId(ctx))));
