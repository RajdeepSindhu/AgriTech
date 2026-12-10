// Password hashing, session token hashing, and input validation helpers.
// Kept free of Next.js server-only imports so Node's test runner can unit-test it directly.

import { randomBytes, scryptSync, timingSafeEqual, createHash, createHmac } from "node:crypto";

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

/** Create a stateless HMAC-SHA256 signed session token (`payload.sig`). */
export function signSessionPayload(payload, secret) {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", secret).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

/** Verify an HMAC-signed session token and return its payload if valid and unexpired. */
export function verifySessionPayload(token, secret, now = Date.now()) {
  if (typeof token !== "string" || typeof secret !== "string" || !secret) return null;
  const dot = token.indexOf(".");
  if (dot <= 0 || dot === token.length - 1) return null;
  const encoded = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!encoded || !sig || sig.includes(".")) return null;

  const expected = createHmac("sha256", secret).update(encoded).digest();
  let actual;
  try {
    actual = Buffer.from(sig, "base64url");
  } catch {
    return null;
  }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

  try {
    const data = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (
      !data ||
      typeof data.id !== "number" ||
      typeof data.name !== "string" ||
      typeof data.email !== "string" ||
      typeof data.exp !== "number" ||
      data.exp <= now
    ) {
      return null;
    }
    return { id: data.id, name: data.name, email: data.email };
  } catch {
    return null;
  }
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
