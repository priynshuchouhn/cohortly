import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route, routeId, type IdContext } from "@/lib/http";
import { removeTask, taskPatchSchema, updateTask } from "@/lib/study";

export const PATCH = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["STUDENT"]);
  return NextResponse.json(await updateTask(user, await routeId(ctx), taskPatchSchema.parse(await req.json())));
});

export const DELETE = route<IdContext>(async (req, ctx) => NextResponse.json(await removeTask(await requireUser(req, ["STUDENT"]), await routeId(ctx))));
