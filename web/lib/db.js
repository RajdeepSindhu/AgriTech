// Database access for the whole web app.
// `server-only` makes the build fail if this module is ever imported into browser code,
// so the database path and SQL never reach the client.
import "server-only";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

// The Python pipeline writes this file (src/analytics/build_model.py + build_predictions.py).
const DB_PATH = process.env.AGRITECH_DB_PATH ?? path.join(process.cwd(), "..", "Dataset", "agritech_analytics.db");

let db = null;

// One shared read-only connection per server process, opened on first use.
// Read-only means the app can never modify the data, and the Python pipeline can rebuild
// the file while the app is running.
function getDb() {
  if (!db) db = new DatabaseSync(DB_PATH, { readOnly: true });
  return db;
}

// Query helpers. Always pass user-influenced values through `params` (bound as `?`),
// never by building them into the SQL string.
// node:sqlite returns null-prototype rows; React can't pass those to Client Components,
// so copy each row into a plain object.
export function all(sql, params = []) {
  return getDb()
    .prepare(sql)
    .all(...params)
    .map((row) => ({ ...row }));
}

export function one(sql, params = []) {
  const row = getDb()
    .prepare(sql)
    .get(...params);
  return row ? { ...row } : undefined;
}
