import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { createRound, mockRoundSchema } from "@/lib/mock";

export const POST = route(async req => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(await createRound(user, mockRoundSchema.parse(await req.json())), { status: 201 });
});
