import crypto from "crypto";
import { HttpError } from "./http";

/** Validates external scheduler requests without exposing the configured secret. */
export function authorizeCron(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) throw new HttpError(503, "Scheduled jobs are not configured");
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const hash = (value: string) => crypto.createHash("sha256").update(value).digest();
  if (!crypto.timingSafeEqual(hash(given), hash(secret))) throw new HttpError(401, "Invalid credentials");
}
