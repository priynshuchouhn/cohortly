import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { IdContext, route, routeId } from "@/lib/http";
import { addInlineComment } from "@/lib/services";
import { inlineCommentSchema } from "@/lib/validation";

export const POST = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(await addInlineComment(user, await routeId(ctx), inlineCommentSchema.parse(await req.json())), { status: 201 });
});
