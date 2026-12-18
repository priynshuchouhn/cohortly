import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route, routeId, type IdContext } from "@/lib/http";
import { bookSlot, cancelSlot } from "@/lib/office";
import { officeBookSchema } from "@/lib/validation";

/** A student books the slot. */
export const POST = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["STUDENT"]);
  const { topic } = officeBookSchema.parse(await req.json().catch(() => ({})));
  return NextResponse.json(await bookSlot(user, await routeId(ctx), topic));
});

/** A student gives the slot back; staff remove it. */
export const DELETE = route<IdContext>(async (req, ctx) => NextResponse.json(await cancelSlot(await requireUser(req), await routeId(ctx))));
