import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Upload } from "@/lib/models";
import { HttpError, forbidden, route } from "@/lib/http";
import { ALLOWED_TYPES, MAX_UPLOAD_BYTES, newStorageKey, objectStore } from "@/lib/storage";

export const POST = route(async req => {
  const user = await requireUser(req);
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const kind = form?.get("kind");
  if (!(file instanceof File) || (kind !== "AUDIO" && kind !== "RESOURCE")) throw new HttpError(400, "Send a file and its kind");
  // Students record explanations; only staff publish resources.
  if (kind === "RESOURCE" && user.role === "STUDENT") throw forbidden();
  if (kind === "AUDIO" && user.role !== "STUDENT") throw forbidden();
  if (file.size === 0) throw new HttpError(400, "The file is empty");
  if (file.size > MAX_UPLOAD_BYTES) throw new HttpError(413, "Files can be at most 8 MB");
  const contentType = file.type.split(";")[0].trim().toLowerCase();
  if (!(ALLOWED_TYPES[kind] as readonly string[]).includes(contentType)) throw new HttpError(415, "This file type is not accepted");

  const bytes = Buffer.from(await file.arrayBuffer());
  // A PDF is shown inside the page, so make sure it really is one.
  if (contentType === "application/pdf" && !bytes.subarray(0, 1024).includes("%PDF-")) throw new HttpError(415, "This file is not a valid PDF");
  const key = newStorageKey(user.institutionId);
  await objectStore().put(key, bytes, contentType);
  await connectDb();
  const upload = await Upload.create({ institutionId: user.institutionId, ownerId: user.id, cohortId: user.role === "STUDENT" ? user.cohortId : undefined, kind, key, filename: file.name.slice(0, 200), contentType, size: file.size });
  return NextResponse.json({ id: String(upload._id), url: `/api/files/${upload._id}`, filename: upload.filename }, { status: 201 });
});
