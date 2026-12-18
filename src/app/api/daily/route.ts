import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { dailyProblem, solveDaily } from "@/lib/fun";

/** Today's problem for the signed-in student's cohort, or null when the pool is empty. */
export const GET = route(async req => {
  const user = await requireUser(req);
  return NextResponse.json(await dailyProblem(user));
});

/** Marks today's problem as solved for the signed-in student. */
export const POST = route(async req => {
  const user = await requireUser(req, ["STUDENT"]);
  return NextResponse.json(await solveDaily(user), { status: 201 });
});
