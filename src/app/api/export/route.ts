import { requireUser } from "@/lib/auth";
import { HttpError, route } from "@/lib/http";
import { requireCohortAccess } from "@/lib/manage";
import { ExportType, exportCsv } from "@/lib/reports";
import { objectId } from "@/lib/validation";

const TYPES: ExportType[] = ["students", "attendance", "submissions"];

export const GET = route(async req => {
  const user = await requireUser(req, ["ADMIN", "INSTRUCTOR"]);
  const cohortId = objectId.parse(req.nextUrl.searchParams.get("cohort"));
  const type = req.nextUrl.searchParams.get("type") as ExportType;
  if (!TYPES.includes(type)) throw new HttpError(400, "Unknown export type");
  const cohort = await requireCohortAccess(user, cohortId);
  const csv = await exportCsv(user.institutionId, cohortId, type);
  const filename = `${String(cohort.code).replace(/[^\w-]/g, "")}-${type}-${new Date().toISOString().slice(0, 10)}.csv`;
  // The byte-order mark makes Excel read the file as UTF-8.
  return new Response(`\uFEFF${csv}`, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${filename}"`, "cache-control": "no-store" } });
});
