import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { User } from "@/lib/models";
import { HttpError, route } from "@/lib/http";
import { appUrl } from "@/lib/mail";
import { newTopic, ntfyEnabled, ntfyServer, sendNtfy } from "@/lib/ntfy";

/** Turns ntfy on (creating the person's private channel), or sends another test message if it is already on. */
export const POST = route(async req => {
  const user = await requireUser(req);
  if (!ntfyEnabled()) throw new HttpError(400, "ntfy is turned off on this server");
  const { rotate } = (await req.json().catch(() => ({}))) as { rotate?: boolean };
  await connectDb();
  const account = await User.findById(user.id).select("+ntfyTopic");
  if (!account.ntfyTopic || rotate) { account.ntfyTopic = newTopic(); await account.save(); }
  const delivered = await sendNtfy(account.ntfyTopic, { title: "Cohortly is connected", message: "You will get feedback, reminders and announcements here.", click: `${appUrl()}/notifications` });
  return NextResponse.json({ topic: account.ntfyTopic, server: ntfyServer(), delivered });
});

export const DELETE = route(async req => {
  const user = await requireUser(req);
  await connectDb();
  await User.updateOne({ _id: user.id }, { $unset: { ntfyTopic: 1 } });
  return NextResponse.json({ ok: true });
});
