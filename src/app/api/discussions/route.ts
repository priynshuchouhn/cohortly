import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { HttpError, route } from "@/lib/http";
import { createPost, listThreads } from "@/lib/engage";
import { objectId, postSchema } from "@/lib/validation";

export const GET = route(async req => {
  const user = await requireUser(req);
  const type = req.nextUrl.searchParams.get("targetType");
  if (type !== "ASSIGNMENT" && type !== "SESSION") throw new HttpError(400, "Unknown discussion type");
  return NextResponse.json(await listThreads(user, type, objectId.parse(req.nextUrl.searchParams.get("targetId"))));
});

export const POST = route(async req => {
  const user = await requireUser(req);
  return NextResponse.json(await createPost(user, postSchema.parse(await req.json())), { status: 201 });
});
