import { HttpError } from "./http";

type Entry = { count: number; resetAt: number };

/**
 * Fixed-window limiter held in process memory. It protects a single Node process;
 * a multi-instance deployment still needs a shared limiter at the proxy or in a store.
 */
export function createLimiter(max: number, windowMs: number) {
  const entries = new Map<string, Entry>();
  return {
    /** Throws 429 when the key has used up its attempts. */
    check(key: string) {
      const now = Date.now();
      const entry = entries.get(key);
      if (entry && entry.resetAt > now && entry.count >= max) {
        const seconds = Math.ceil((entry.resetAt - now) / 1000);
        throw new HttpError(429, "Too many attempts. Try again later.", { "Retry-After": String(seconds) });
      }
    },
    fail(key: string) {
      const now = Date.now();
      if (entries.size > 10000) for (const [k, v] of entries) if (v.resetAt <= now) entries.delete(k);
      const entry = entries.get(key);
      if (!entry || entry.resetAt <= now) entries.set(key, { count: 1, resetAt: now + windowMs });
      else entry.count += 1;
    },
    reset(key: string) {
      entries.delete(key);
    },
  };
}
