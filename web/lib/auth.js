// Server-side authentication helpers: HMAC-signed httpOnly cookie sessions + SQLite user store.
import "server-only";
import { cookies, headers } from "next/headers";
import {
  hashPassword,
  hashSessionToken,
  signSessionPayload,
  verifyPassword,
  verifySessionPayload,
} from "./auth-crypto";
import {
  createUserRecord,
  deleteSessionByHash,
  findSessionUser,
  findUserByEmail,
  insertSession,
} from "./auth-db";

export const SESSION_COOKIE = "agritech_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

function getSessionSecret() {
  return (
    process.env.AUTH_SECRET ||
    process.env.VERCEL_PROJECT_ID ||
    "krishi-intelligence-local-session-secret"
  );
}

async function setSessionCookie(token, expiresAt) {
  const headerStore = await headers();
  const proto = headerStore.get("x-forwarded-proto");
  const isHttps = proto ? proto.split(",")[0].trim() === "https" : false;
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    expires: new Date(expiresAt),
  });
}

/** Issue a signed httpOnly session cookie (and record it in SQLite when available). */
export async function createSession(user) {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const token = signSessionPayload(
    { id: user.id, name: user.name, email: user.email, exp: expiresAt },
    getSessionSecret(),
  );
  try {
    insertSession({ tokenHash: hashSessionToken(token), userId: user.id, expiresAt });
  } catch (err) {
    console.warn("Could not persist session row in SQLite", err);
  }
  await setSessionCookie(token, expiresAt);
}

/** Register a new user, start a session, and return `{ ok, user }` or `{ ok: false, status, error }`. */
export async function registerUser({ name, email, password }) {
  if (findUserByEmail(email)) {
    return { ok: false, status: 409, error: "An account with this email already exists." };
  }
  const passwordHash = hashPassword(password);
  try {
    const user = createUserRecord({ name, email, passwordHash });
    await createSession(user);
    return { ok: true, user };
  } catch (err) {
    if (String(err?.message).includes("UNIQUE")) {
      return { ok: false, status: 409, error: "An account with this email already exists." };
    }
    throw err;
  }
}

/** Verify credentials, start a session, and return `{ ok, user }` or `{ ok: false, status, error }`. */
export async function authenticateUser({ email, password }) {
  const record = findUserByEmail(email);
  if (!record || !verifyPassword(password, record.password_hash)) {
    return { ok: false, status: 401, error: "Invalid email or password." };
  }
  const user = {
    id: Number(record.id),
    name: record.name,
    email: record.email,
    createdAt: record.created_at,
  };
  await createSession(user);
  return { ok: true, user };
}

/** Delete the active session from SQLite (if present) and clear the session cookie. */
export async function logoutUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    try {
      deleteSessionByHash(hashSessionToken(token));
    } catch {
      // Ignore missing temp DB on serverless containers
    }
  }
  cookieStore.delete(SESSION_COOKIE);
}

/** Return the currently signed-in user or `null`. Call inside `<Suspense>` under Cache Components. */
export async function getCurrentUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  // Verify the stateless HMAC-signed session token first so sessions work across serverless instances.
  const signedUser = verifySessionPayload(token, getSessionSecret());
  if (signedUser) return signedUser;

  // Fallback lookup for any legacy opaque session token stored locally.
  try {
    return findSessionUser(hashSessionToken(token));
  } catch {
    return null;
  }
}
