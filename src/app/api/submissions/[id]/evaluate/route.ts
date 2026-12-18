import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { evaluateSubmission } from "@/lib/services";
import { evaluationSchema, objectId } from "@/lib/validation";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, ctx) => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  const id = objectId.parse((await ctx.params).id);
  const input = evaluationSchema.parse(await req.json());
  return NextResponse.json(await evaluateSubmission(user, id, input));
});
