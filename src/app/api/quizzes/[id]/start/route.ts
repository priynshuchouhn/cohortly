import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { IdContext, route, routeId } from "@/lib/http";
import { startQuiz } from "@/lib/quiz";

export const POST = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["STUDENT"]);
  return NextResponse.json(await startQuiz(user, await routeId(ctx)));
});
