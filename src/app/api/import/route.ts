import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { bulkImport } from "@/lib/bulk";
import { bulkSchema } from "@/lib/validation";

/** Bulk upload of daily problems, modules, a whole curriculum, or a cohort's assignments. Without `commit` it only previews and writes nothing. */
export const POST = route(async req => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  const { kind, courseId, cohortId, rows, commit } = bulkSchema.parse(await req.json());
  return NextResponse.json(await bulkImport(user, kind, rows, Boolean(commit), courseId, cohortId), { status: commit ? 201 : 200 });
});
