import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { IdContext, route, routeId } from "@/lib/http";
import { removeQuiz, updateQuiz } from "@/lib/quiz";
import { quizPatchSchema } from "@/lib/validation";

export const PATCH = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(await updateQuiz(user, await routeId(ctx), quizPatchSchema.parse(await req.json())));
});

export const DELETE = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  await removeQuiz(user, await routeId(ctx));
  return NextResponse.json({ ok: true });
});
