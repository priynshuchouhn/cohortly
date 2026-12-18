import { randomBytes } from "node:crypto";

/** Messages "sent" during tests, instead of going out over the network. */
export const ntfyOutbox: { topic: string; title: string; message: string; click?: string }[] = [];

/** The ntfy server to publish to: the free public one unless NTFY_URL names a self-hosted one. NTFY_URL=off disables it. */
export const ntfyServer = () => (process.env.NTFY_URL ?? "https://ntfy.sh").replace(/\/+$/, "");
export const ntfyEnabled = () => ntfyServer().toLowerCase() !== "off";

/** A channel name nobody can guess. On ntfy, anyone who knows the name can read the channel, so it works like a password. */
export const newTopic = () => `cohortly-${randomBytes(12).toString("hex")}`;

/** Publishes one message to a channel. Never throws; returns whether the server accepted it. */
export async function sendNtfy(topic: string, input: { title: string; message?: string; click?: string }) {
  const payload = { topic, title: input.title.slice(0, 200), message: (input.message || input.title).slice(0, 2000), click: input.click };
  if (process.env.NODE_ENV === "test") { ntfyOutbox.push(payload); return true; }
  if (!ntfyEnabled()) return false;
  try {
    const r = await fetch(ntfyServer(), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload), signal: AbortSignal.timeout(5000) });
    return r.ok;
  } catch (error) {
    console.error("Could not reach ntfy", error);
    return false;
  }
}
