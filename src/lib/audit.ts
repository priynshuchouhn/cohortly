import { connectDb } from "./db";
import { Audit } from "./models";
import type { SessionUser } from "./auth";

type Entry = { action: string; targetType?: string; targetId?: unknown; summary: string };

/** Records who did what. A failed write is logged and never blocks the action itself. */
export async function audit(actor: SessionUser, entry: Entry) {
  try {
    await connectDb();
    await Audit.create({ institutionId: actor.institutionId, actorId: actor.id, actorName: actor.name, ...entry });
  } catch (error) {
    console.error("Could not write audit entry", error);
  }
}
