import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Practice } from "@/lib/models";
import { route } from "@/lib/http";
import { addPractice } from "@/lib/fun";
import { practiceSchema } from "@/lib/validation";

/** The pool the daily problem is drawn from. Staff only, so students cannot read ahead. */
export const GET = route(async req => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  await connectDb();
  return NextResponse.json(await Practice.find({ institutionId: user.institutionId }).sort({ createdAt: 1, _id: 1 }).lean());
});

export const POST = route(async req => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(await addPractice(user, practiceSchema.parse(await req.json())), { status: 201 });
});
