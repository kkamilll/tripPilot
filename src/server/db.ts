/**
 * Baza danych TripPilot (tylko po stronie serwera).
 *
 * SQLite wbudowany w Node.js (node:sqlite): jeden plik, bez instalowania serwera bazy.
 * Plik: data/trippilot.db (albo ścieżka z TRIPPILOT_DB). Zdjęcia z pamiętnika: data/uploads/.
 *
 * Tabele:
 *  - users, sessions: konta i zalogowane urządzenia (w bazie jest tylko skrót tokenu sesji),
 *  - trips: podróż jako JSON + właściciel, numer wersji i kod zaproszenia,
 *  - trip_members: osoby, które dołączyły do podróży przez zaproszenie,
 *  - diary_entries, diary_photos: prywatny pamiętnik każdego użytkownika (zdjęcia z datą i GPS z EXIF),
 *  - settings: ustawienia serwera (np. klucz Gemini),
 *  - geocache: zapamiętane wyniki wyszukiwania miejsc (OpenStreetMap ma limit 1 zapytania/s).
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
    CREATE TABLE IF NOT EXISTS trips (
      id TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS trip_members (
      trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      joined_at TEXT NOT NULL,
      PRIMARY KEY (trip_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS trip_members_user ON trip_members(user_id);
    CREATE TABLE IF NOT EXISTS diary_entries (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      trip_id TEXT,
      date TEXT NOT NULL,
      data TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS diary_user_date ON diary_entries(user_id, date);
    CREATE TABLE IF NOT EXISTS diary_photos (
      name TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      entry_id TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS diary_photos_user ON diary_photos(user_id);
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS geocache (
      query TEXT PRIMARY KEY,
      result TEXT NOT NULL,
      at INTEGER NOT NULL
    );
  `);
  migrate(db);
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now());
  db.prepare("DELETE FROM geocache WHERE at < ?").run(Date.now() - 30 * 86_400_000);
  return db;
}

/** Wersja schematu: zwiększ przy każdej nowej migracji, żeby objęła też już otwarte połączenie. */
const SCHEMA_VERSION = 2;

/** Dokładanie kolumn do starszych baz (bezpieczne do wielokrotnego uruchomienia). */
function migrate(db: DatabaseSync): void {
  // Starsze bazy (sprzed kont): dokładamy kolumny do tabeli podróży.
  const cols = columns(db, "trips");
  if (!cols.has("owner_id")) db.exec("ALTER TABLE trips ADD COLUMN owner_id TEXT");
  if (!cols.has("rev")) db.exec("ALTER TABLE trips ADD COLUMN rev INTEGER NOT NULL DEFAULT 1");
  if (!cols.has("invite_token")) db.exec("ALTER TABLE trips ADD COLUMN invite_token TEXT");
  // Data zrobienia i GPS zdjęcia (z EXIF, odczytane w przeglądarce przed zmniejszeniem).
  const photoCols = columns(db, "diary_photos");
  if (!photoCols.has("lat")) db.exec("ALTER TABLE diary_photos ADD COLUMN lat REAL");
  if (!photoCols.has("lng")) db.exec("ALTER TABLE diary_photos ADD COLUMN lng REAL");
  if (!photoCols.has("taken_at")) db.exec("ALTER TABLE diary_photos ADD COLUMN taken_at TEXT");
  db.exec(`
    CREATE INDEX IF NOT EXISTS trips_owner ON trips(owner_id);
    CREATE UNIQUE INDEX IF NOT EXISTS trips_invite ON trips(invite_token) WHERE invite_token IS NOT NULL;
  `);
}

// Jedno połączenie na proces (w trybie dev przeżywa przeładowania modułów, dlatego po zmianie
// kodu migracje dogrywamy też do połączenia otwartego przez starszą wersję).
const g = globalThis as unknown as { __tripDb?: DatabaseSync; __tripDbSchema?: number };

export function db(): DatabaseSync {
  if (!g.__tripDb) g.__tripDb = open();
  else if (g.__tripDbSchema !== SCHEMA_VERSION) migrate(g.__tripDb);
  g.__tripDbSchema = SCHEMA_VERSION;
  return g.__tripDb;
}

/** Kilka zapytań jako jedna transakcja (wszystko albo nic). Zagnieżdżone wywołania dołączają do zewnętrznej. */
let depth = 0;
export function tx<T>(fn: () => T): T {
  const d = db();
  if (depth > 0) return fn();
  d.exec("BEGIN IMMEDIATE");
  depth++;
  try {
    const out = fn();
    d.exec("COMMIT");
    return out;
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  } finally {
    depth--;
  }
}
