import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { bulkModules } from "@/lib/remove";
import { moduleBulkSchema } from "@/lib/validation";

/** One action on several modules at once: publish, move to draft, delete, or empty of notes, videos and practice questions. */
export const POST = route(async req => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  return NextResponse.json(await bulkModules(user, moduleBulkSchema.parse(await req.json())));
});
