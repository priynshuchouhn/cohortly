import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { createPost } from "@/lib/engage";
import { listDoubts } from "@/lib/doubts";

export const GET = route(async req => NextResponse.json(await listDoubts(await requireUser(req))));

/** Asks a question from the doubts page, where the target is chosen from one list of assignments and sessions. */
export const POST = route(async req => {
  const user = await requireUser(req);
  const input = z.object({ target: z.string().regex(/^(ASSIGNMENT|SESSION):[0-9a-f]{24}$/), body: z.string().trim().min(2).max(4000) }).parse(await req.json());
  const [targetType, targetId] = input.target.split(":") as ["ASSIGNMENT" | "SESSION", string];
  return NextResponse.json(await createPost(user, { targetType, targetId, body: input.body }), { status: 201 });
});
