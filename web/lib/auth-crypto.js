// Password hashing, session token hashing, and input validation helpers.
// Kept free of Next.js server-only imports so Node's test runner can unit-test it directly.

import { randomBytes, scryptSync, timingSafeEqual, createHash } from "node:crypto";

const SCRYPT_KEYLEN = 64;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Hash a plaintext password with a random 16-byte salt using scrypt. */
export function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, SCRYPT_KEYLEN).toString("hex");
  return `${salt}:${derived}`;
}

/** Constant-time verification of a plaintext password against a stored `salt:hash` string. */
export function verifyPassword(password, stored) {
  if (typeof password !== "string" || typeof stored !== "string") return false;
  const parts = stored.split(":");
  if (parts.length !== 2) return false;
  const [salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = scryptSync(password, salt, SCRYPT_KEYLEN);
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

/** Generate an opaque random session token for the httpOnly cookie. */
export function generateSessionToken() {
  return randomBytes(32).toString("hex");
}

/** Hash a raw session token before storing or looking it up in SQLite. */
export function hashSessionToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

/** Validate and normalize registration/login inputs. Returns `{ ok, error, values }`. */
export function validateAuthInput({ mode, name, email, password }) {
  const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  const rawPassword = typeof password === "string" ? password : "";
  const cleanName = typeof name === "string" ? name.trim() : "";

  if (mode === "register") {
    if (cleanName.length < 2 || cleanName.length > 80) {
      return { ok: false, error: "Name must be between 2 and 80 characters." };
    }
  }

  if (!cleanEmail || cleanEmail.length > 254 || !EMAIL_RE.test(cleanEmail)) {
    return { ok: false, error: "Enter a valid email address." };
  }

  if (mode === "register") {
    if (rawPassword.length < 8 || rawPassword.length > 128) {
      return { ok: false, error: "Password must be between 8 and 128 characters." };
    }
  } else if (!rawPassword || rawPassword.length > 128) {
    return { ok: false, error: "Enter your password." };
  }

  return {
    ok: true,
    values: {
      name: cleanName,
      email: cleanEmail,
      password: rawPassword,
    },
  };
}
