import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { focusSchema, myFocus, settleFocus, startFocus, stopFocus } from "@/lib/study";

/** The running block, if any, for the small timer that follows the student around the app. */
export const GET = route(async req => {
  const user = await requireUser(req, ["STUDENT"]);
  await settleFocus(user);
  return NextResponse.json(await myFocus(user), { headers: { "cache-control": "no-store" } });
});

/** Start a focus block on a task (or on nothing in particular). */
export const POST = route(async req => {
  const user = await requireUser(req, ["STUDENT"]);
  return NextResponse.json(await startFocus(user, focusSchema.parse(await req.json())));
});

/** End the running block, early or on time. The minutes worked are added to its task. */
export const DELETE = route(async req => NextResponse.json(await stopFocus(await requireUser(req, ["STUDENT"]))));
