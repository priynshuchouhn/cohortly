import { NextResponse } from "next/server";
import { requireApiKey } from "@/lib/api-keys";
import { ENDPOINTS } from "@/lib/erp";
import { route } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Lists what a key can read; also a simple way for an integrator to test their key. */
export const GET = route(async req => {
  await requireApiKey(req);
  return NextResponse.json({ ok: true, version: 1, endpoints: ENDPOINTS }, { headers: { "cache-control": "no-store" } });
});
