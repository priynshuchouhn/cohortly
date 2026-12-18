import crypto from "crypto";

const DEV_SECRET = "dev-only-secret-change-before-production-32";
const PLACEHOLDER = "replace-with-at-least-32-random-characters";

/** The application secret. Refuses to run in production with a missing, short, or placeholder value. */
export function appSecret() {
  const value = process.env.JWT_SECRET;
  if (value && value !== PLACEHOLDER && value.length >= 32) return value;
  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET must be set to a random value of at least 32 characters");
  }
  return value || DEV_SECRET;
}

/** A purpose-specific key, so session JWTs and attendance tokens never share signing material. */
export function derivedKey(purpose: string) {
  return crypto.createHmac("sha256", appSecret()).update(purpose).digest();
}
