import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { IdContext, route, routeId } from "@/lib/http";
import { setExtension } from "@/lib/manage";
import { extensionSchema } from "@/lib/validation";

/** Sets one student's deadline for this assignment; a null deadline removes their extension. */
export const POST = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  const item = await setExtension(user, await routeId(ctx), extensionSchema.parse(await req.json()));
  return NextResponse.json(item.extensions);
});
