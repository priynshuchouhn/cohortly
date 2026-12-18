import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { createQuiz } from "@/lib/quiz";
import { quizSchema } from "@/lib/validation";

export const POST = route(async req => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(await createQuiz(user, quizSchema.parse(await req.json())), { status: 201 });
});
