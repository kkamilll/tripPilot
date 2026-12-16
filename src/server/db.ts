/**
 * Baza danych TripPilot (tylko po stronie serwera).
 *
 * Lokalnie: SQLite wbudowany w Node.js (node:sqlite) — jeden plik, bez instalowania serwera bazy.
 * Plik: data/trippilot.db (albo ścieżka z TRIPPILOT_DB).
 *
 * Na hostingu: wystarczy podmienić implementację `TripStore` (np. na PostgreSQL) — reszta aplikacji
 * korzysta tylko z tego interfejsu.
 */
import "server-only";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export interface StoredTrip {
  id: string;
  data: string;
  updatedAt: string;
}

export interface TripStore {
  list(): StoredTrip[];
  upsert(id: string, data: string): void;
  remove(id: string): void;
  removeAll(): void;
}

function openSqlite(file: string): TripStore {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS trips (
      id TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  const listQ = db.prepare("SELECT id, data, updated_at AS updatedAt FROM trips ORDER BY updated_at DESC");
  const upsertQ = db.prepare(
    "INSERT INTO trips (id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at"
  );
  const removeQ = db.prepare("DELETE FROM trips WHERE id = ?");
  const removeAllQ = db.prepare("DELETE FROM trips");
  return {
    list: () => listQ.all() as unknown as StoredTrip[],
    upsert: (id, data) => void upsertQ.run(id, data, new Date().toISOString()),
    remove: (id) => void removeQ.run(id),
    removeAll: () => void removeAllQ.run(),
  };
}

// Jedno połączenie na proces (w trybie dev przeżywa przeładowania modułów).
const g = globalThis as unknown as { __tripStore?: TripStore };

export function store(): TripStore {
  if (!g.__tripStore) g.__tripStore = openSqlite(process.env.TRIPPILOT_DB || path.join(process.cwd(), "data", "trippilot.db"));
  return g.__tripStore;
}
