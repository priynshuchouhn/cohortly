import crypto from "crypto";
import { NextResponse } from "next/server";
import { HttpError, route } from "@/lib/http";
import { runScheduledJobs } from "@/lib/jobs";

/** For platform schedulers. Send `Authorization: Bearer <CRON_SECRET>`. */
export const POST = route(async req => {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) throw new HttpError(503, "Scheduled jobs are not configured");
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const hash = (v: string) => crypto.createHash("sha256").update(v).digest();
  if (!crypto.timingSafeEqual(hash(given), hash(secret))) throw new HttpError(401, "Invalid credentials");
  return NextResponse.json(await runScheduledJobs());
});
