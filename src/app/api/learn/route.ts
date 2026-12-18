import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { learningPath, markDone } from "@/lib/path";
import { objectId } from "@/lib/validation";

const schema = z.object({ moduleId: objectId, item: z.string().min(1).max(60), done: z.boolean() });

/** A student's own progress through the notes, videos and practice of their course. */
export const GET = route(async req => NextResponse.json(await learningPath(await requireUser(req, ["STUDENT"]))));

export const POST = route(async req => {
  const user = await requireUser(req, ["STUDENT"]);
  const { moduleId, item, done } = schema.parse(await req.json());
  return NextResponse.json(await markDone(user, moduleId, item, done));
});
