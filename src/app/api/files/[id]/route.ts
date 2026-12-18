import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Upload } from "@/lib/models";
import { HttpError, IdContext, route, routeId } from "@/lib/http";
import { staffCohortIds } from "@/lib/services";
import { INLINE_TYPES, objectStore } from "@/lib/storage";

export const GET = route<IdContext>(async (req, ctx) => {
  const user = await requireUser(req);
  await connectDb();
  const upload = await Upload.findOne({ _id: await routeId(ctx), institutionId: user.institutionId }).lean();
  const missing = new HttpError(404, "File not found");
  if (!upload) throw missing;

  const owner = String(upload.ownerId) === user.id;
  const cohort = upload.cohortId ? String(upload.cohortId) : null;
  if (user.role === "STUDENT") {
    // Students read their own recordings and the resources published to their cohort.
    // Notes attached to a curriculum module are open to the whole institution.
    const allowed = owner || (upload.kind === "RESOURCE" && (Boolean(upload.moduleId) || (cohort !== null && cohort === user.cohortId)));
    if (!allowed) throw missing;
  } else if (!owner && !upload.moduleId) {
    const cohorts = await staffCohortIds(user);
    if (cohorts && (!cohort || !cohorts.includes(cohort))) throw missing;
  }

  const data = await objectStore().get(upload.key);
  if (!data) throw missing;
  const inline = INLINE_TYPES.includes(upload.contentType);
  const name = encodeURIComponent(upload.filename || "download");
  return new Response(new Uint8Array(data), {
    headers: {
      "content-type": upload.contentType,
      "content-length": String(data.length),
      "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${name}`,
      "x-content-type-options": "nosniff",
      // Browsers refuse to run their PDF viewer inside a sandbox, so PDFs are instead limited to being framed by this site only.
      "content-security-policy": upload.contentType === "application/pdf" ? "frame-ancestors 'self'" : "default-src 'none'; sandbox",
      "cache-control": "private, max-age=300",
    },
  });
});
