import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { addMistake, mistakeSchema } from "@/lib/learn";

export const POST = route(async req => {
  const user = await requireUser(req, ["STUDENT"]);
  return NextResponse.json(await addMistake(user, mistakeSchema.parse(await req.json())), { status: 201 });
});
