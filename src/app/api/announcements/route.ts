import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { announcementsFor, postAnnouncement } from "@/lib/announce";
import { announcementSchema } from "@/lib/validation";

export const GET = route(async req => NextResponse.json(await announcementsFor(await requireUser(req), 50)));

export const POST = route(async req => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(await postAnnouncement(user, announcementSchema.parse(await req.json())), { status: 201 });
});
