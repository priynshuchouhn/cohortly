import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { IdContext, route, routeId } from "@/lib/http";
import { submitQuiz } from "@/lib/quiz";
import { quizAnswersSchema } from "@/lib/validation";

export const POST = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["STUDENT"]);
  return NextResponse.json(await submitQuiz(user, await routeId(ctx), quizAnswersSchema.parse(await req.json())));
});
