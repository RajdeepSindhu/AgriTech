// Server-side authentication helpers: cookie sessions backed by SQLite.
import "server-only";
import { cookies, headers } from "next/headers";
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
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

/** Issue a new SQLite session and write its httpOnly cookie. */
export async function createSession(userId) {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const expiresAt = Date.now() + SESSION_TTL_MS;
  insertSession({ tokenHash, userId, expiresAt });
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
    await createSession(user.id);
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
  await createSession(record.id);
  return {
    ok: true,
    user: {
      id: record.id,
      name: record.name,
      email: record.email,
      createdAt: record.created_at,
    },
  };
}

/** Delete the active session from SQLite and clear the session cookie. */
export async function logoutUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    deleteSessionByHash(hashSessionToken(token));
  }
  cookieStore.delete(SESSION_COOKIE);
}

/** Return the currently signed-in user or `null`. Call inside `<Suspense>` under Cache Components. */
export async function getCurrentUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return findSessionUser(hashSessionToken(token));
}
