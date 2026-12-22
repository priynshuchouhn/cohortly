import { NextResponse } from "next/server";
import { requireApiKey } from "@/lib/api-keys";
import { erpSubmissions } from "@/lib/erp";
import { route } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Read-only, for outside systems holding an API key. */
export const GET = route(async req => {
  const { institutionId } = await requireApiKey(req);
  return NextResponse.json(await erpSubmissions(institutionId, req.nextUrl.searchParams), { headers: { "cache-control": "no-store" } });
});
