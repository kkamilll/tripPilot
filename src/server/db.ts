/**
 * Baza danych TripPilot (tylko po stronie serwera).
 *
 * SQLite wbudowany w Node.js (node:sqlite): jeden plik, bez instalowania serwera bazy.
 * Plik: data/trippilot.db (albo ścieżka z TRIPPILOT_DB). Zdjęcia z dziennika: data/uploads/.
 *
 * Tabele:
 *  - users, sessions: konta i zalogowane urządzenia (w bazie jest tylko skrót tokenu sesji),
 *  - trips: podróż jako JSON + właściciel, numer wersji i kod zaproszenia,
 *  - trip_members: osoby, które dołączyły do podróży przez zaproszenie,
 *  - photos: zdjęcia z dziennika (plik na dysku + podróż, do której należą).
 */
import "server-only";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const DB_FILE = process.env.TRIPPILOT_DB || path.join(process.cwd(), "data", "trippilot.db");
export const UPLOAD_DIR = path.join(path.dirname(DB_FILE), "uploads");

function columns(db: DatabaseSync, table: string): Set<string> {
  return new Set((db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name));
}

function open(): DatabaseSync {
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const db = new DatabaseSync(DB_FILE);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 3000;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS trips (
      id TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
    CREATE TABLE IF NOT EXISTS trip_members (
      trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      joined_at TEXT NOT NULL,
      PRIMARY KEY (trip_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS trip_members_user ON trip_members(user_id);
    CREATE TABLE IF NOT EXISTS photos (
      name TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS photos_trip ON photos(trip_id);
  `);
  // Baza z wersji bez kont: dokładamy kolumny. Podróże bez właściciela przejmie pierwsze konto.
  const cols = columns(db, "trips");
  if (!cols.has("owner_id")) db.exec("ALTER TABLE trips ADD COLUMN owner_id TEXT");
  if (!cols.has("rev")) db.exec("ALTER TABLE trips ADD COLUMN rev INTEGER NOT NULL DEFAULT 1");
  if (!cols.has("invite_token")) db.exec("ALTER TABLE trips ADD COLUMN invite_token TEXT");
  db.exec(`
    CREATE INDEX IF NOT EXISTS trips_owner ON trips(owner_id);
    CREATE UNIQUE INDEX IF NOT EXISTS trips_invite ON trips(invite_token) WHERE invite_token IS NOT NULL;
  `);
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now());
  return db;
}

// Jedno połączenie na proces (w trybie dev przeżywa przeładowania modułów).
const g = globalThis as unknown as { __tripDb?: DatabaseSync };

export function db(): DatabaseSync {
  if (!g.__tripDb) g.__tripDb = open();
  return g.__tripDb;
}

/** Kilka zapytań jako jedna transakcja (wszystko albo nic). */
export function tx<T>(fn: () => T): T {
  const d = db();
  d.exec("BEGIN IMMEDIATE");
  try {
    const out = fn();
    d.exec("COMMIT");
    return out;
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  }
}
