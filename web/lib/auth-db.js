// Writable SQLite store for user accounts and sessions.
// Kept separate from `Dataset/agritech_analytics.db` (which is opened read-only).
// Falls back to the OS temp directory (e.g. /tmp/agritech_auth.db on Vercel) if Dataset/ is read-only.
import "server-only";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const PRIMARY_DB_PATH =
  process.env.AGRITECH_AUTH_DB_PATH ?? path.join(process.cwd(), "..", "Dataset", "agritech_auth.db");
const FALLBACK_DB_PATH = path.join(os.tmpdir(), "agritech_auth.db");

let authDb = null;

function openAndInit(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
  `);
  return db;
}

function getAuthDb() {
  if (!authDb) {
    if (process.env.AGRITECH_AUTH_DB_PATH) {
      authDb = openAndInit(PRIMARY_DB_PATH);
    } else if (process.env.VERCEL) {
      authDb = openAndInit(FALLBACK_DB_PATH);
    } else {
      try {
        authDb = openAndInit(PRIMARY_DB_PATH);
      } catch (err) {
        console.warn(`Primary auth DB unavailable (${PRIMARY_DB_PATH}); falling back to ${FALLBACK_DB_PATH}`, err);
        authDb = openAndInit(FALLBACK_DB_PATH);
      }
    }
  }
  return authDb;
}

export function findUserByEmail(email) {
  const row = getAuthDb()
    .prepare("SELECT id, name, email, password_hash, created_at FROM users WHERE email = ?")
    .get(email);
  return row ? { ...row } : null;
}

export function createUserRecord({ name, email, passwordHash }) {
  const db = getAuthDb();
  const info = db
    .prepare("INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)")
    .run(name, email, passwordHash);
  const row = db
    .prepare("SELECT id, name, email, created_at FROM users WHERE id = ?")
    .get(info.lastInsertRowid);
  return row ? { id: Number(row.id), name: row.name, email: row.email, createdAt: row.created_at } : null;
}

export function insertSession({ tokenHash, userId, expiresAt }) {
  const db = getAuthDb();
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());
  db.prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)").run(tokenHash, userId, expiresAt);
}

export function findSessionUser(tokenHash) {
  const db = getAuthDb();
  const row = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.created_at AS createdAt, s.expires_at AS expiresAt
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = ?`,
    )
    .get(tokenHash);
  if (!row) return null;
  if (row.expiresAt <= Date.now()) {
    db.prepare("DELETE FROM sessions WHERE id = ?").run(tokenHash);
    return null;
  }
  return { id: Number(row.id), name: row.name, email: row.email, createdAt: row.createdAt };
}

export function deleteSessionByHash(tokenHash) {
  getAuthDb().prepare("DELETE FROM sessions WHERE id = ?").run(tokenHash);
}
