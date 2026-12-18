import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Module } from "@/lib/models";
import { route } from "@/lib/http";
import { logActivity } from "@/lib/activity";
import { objectId } from "@/lib/validation";

const schema = z.object({ moduleId: objectId, item: z.string().min(1).max(60), label: z.string().trim().min(1).max(160) });

/** Notes that a student opened one of a module's notes, videos or practice questions. */
export const POST = route(async req => {
  const user = await requireUser(req);
  const input = schema.parse(await req.json());
  await connectDb();
  if (await Module.exists({ _id: input.moduleId, institutionId: user.institutionId })) {
    await logActivity(user, { type: "MATERIAL_OPEN", label: input.label, link: `/curriculum/${input.moduleId}`, refId: `${input.moduleId}:${input.item}`, quietMinutes: 60 });
  }
  return NextResponse.json({ ok: true });
});
