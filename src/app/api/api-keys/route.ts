import { NextResponse } from "next/server";
import { apiKeySchema, createApiKey, listApiKeys } from "@/lib/api-keys";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";

export const GET = route(async req => NextResponse.json(await listApiKeys(await requireUser(req, ["ADMIN"]))));

/** The full key is in this response only; it cannot be read again. */
export const POST = route(async req => {
  const user = await requireUser(req, ["ADMIN"]);
  return NextResponse.json(await createApiKey(user, apiKeySchema.parse(await req.json())), { status: 201 });
});
