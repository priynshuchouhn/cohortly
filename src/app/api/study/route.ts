import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { addTask, studyRoom, taskSchema } from "@/lib/study";

/** The student's board, their running timer and how many others are studying. Polled by the page. */
export const GET = route(async req => NextResponse.json(await studyRoom(await requireUser(req, ["STUDENT"])), { headers: { "cache-control": "no-store" } }));

export const POST = route(async req => {
  const user = await requireUser(req, ["STUDENT"]);
  return NextResponse.json(await addTask(user, taskSchema.parse(await req.json())), { status: 201 });
});
