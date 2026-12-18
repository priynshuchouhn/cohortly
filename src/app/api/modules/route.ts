import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Module } from "@/lib/models";
import { route } from "@/lib/http";
import { createModule } from "@/lib/manage";
import { moduleSchema } from "@/lib/validation";

export const GET = route(async req => {
  const user = await requireUser(req);
  await connectDb();
  const query: Record<string, unknown> = { institutionId: user.institutionId };
  if (user.role === "STUDENT") query.status = "PUBLISHED";
  return NextResponse.json(await Module.find(query).sort({ order: 1 }).lean());
});

export const POST = route(async req => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(await createModule(user, moduleSchema.parse(await req.json())), { status: 201 });
});
