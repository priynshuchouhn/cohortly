import { createHash, randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { audit } from "./audit";
import type { SessionUser } from "./auth";
import { connectDb } from "./db";
import { HttpError, forbidden, notFound } from "./http";
import { ApiKey } from "./models";
import { createLimiter } from "./rate-limit";

export const apiKeySchema = z.object({ name: z.string().trim().min(2).max(60) });

const MAX_KEYS = 10;
const hashOf = (key: string) => createHash("sha256").update(key).digest("hex");
// Each key may make 120 requests a minute; an address that keeps sending bad keys is slowed down.
const perKey = createLimiter(120, 60_000);
const badKeys = createLimiter(20, 60_000);

type Row = { _id: unknown; name: string; prefix: string; createdAt: Date; lastUsedAt?: Date; revokedAt?: Date };
const view = (k: Row) => ({ id: String(k._id), name: k.name, prefix: k.prefix, createdAt: k.createdAt, lastUsedAt: k.lastUsedAt ?? null });

function admin(user: SessionUser) {
  if (user.role !== "ADMIN") throw forbidden();
}

export async function listApiKeys(user: SessionUser) {
  admin(user);
  await connectDb();
  return ((await ApiKey.find({ institutionId: user.institutionId, revokedAt: null }).sort({ createdAt: -1 }).lean()) as Row[]).map(view);
}

/** Makes a key and returns it in full. This is the only time it can be read. */
export async function createApiKey(user: SessionUser, input: z.infer<typeof apiKeySchema>) {
  admin(user);
  await connectDb();
  if (await ApiKey.countDocuments({ institutionId: user.institutionId, revokedAt: null }) >= MAX_KEYS) throw new HttpError(400, `You can have up to ${MAX_KEYS} keys. Revoke one you no longer use first.`);
  const key = `ck_${randomBytes(24).toString("base64url")}`;
  const doc = await ApiKey.create({ institutionId: user.institutionId, name: input.name, prefix: key.slice(0, 9), hash: hashOf(key), createdBy: user.id });
  await audit(user, { action: "API_KEY_CREATED", targetType: "ApiKey", targetId: doc._id, summary: `Created API key "${input.name}"` });
  return { ...view(doc.toObject()), key };
}

export async function revokeApiKey(user: SessionUser, id: string) {
  admin(user);
  await connectDb();
  const doc = await ApiKey.findOneAndUpdate({ _id: id, institutionId: user.institutionId, revokedAt: null }, { revokedAt: new Date() });
  if (!doc) throw notFound("API key");
  await audit(user, { action: "API_KEY_REVOKED", targetType: "ApiKey", targetId: doc._id, summary: `Revoked API key "${doc.name}"` });
  return { ok: true };
}

/** Checks the key on a request from an outside system and says which institution it may read. */
export async function requireApiKey(req: NextRequest): Promise<{ institutionId: string; keyId: string }> {
  const bearer = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  const key = bearer ?? req.headers.get("x-api-key") ?? "";
  const from = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  badKeys.check(from);
  const refuse = () => { badKeys.fail(from); return new HttpError(401, "Send a valid API key in the Authorization header: Bearer <key>"); };
  if (!/^ck_[A-Za-z0-9_-]{20,}$/.test(key)) throw refuse();
  await connectDb();
  const doc = await ApiKey.findOne({ hash: hashOf(key), revokedAt: null }).select("institutionId lastUsedAt").lean() as { _id: unknown; institutionId: unknown; lastUsedAt?: Date } | null;
  if (!doc) throw refuse();
  const keyId = String(doc._id);
  perKey.check(keyId);
  perKey.fail(keyId);
  // Last use is kept to the minute so a busy integration does not write on every call.
  if (!doc.lastUsedAt || Date.now() - new Date(doc.lastUsedAt).getTime() > 60_000) await ApiKey.updateOne({ _id: doc._id }, { lastUsedAt: new Date() });
  return { institutionId: String(doc.institutionId), keyId };
}
