/**
 * Pamiętnik: prywatne wpisy użytkownika ze zdjęciami. Wpis może (nie musi) być przypisany
 * do podróży. Wpisy i zdjęcia widzi wyłącznie ich autor.
 *
 * Zdjęcia zapisujemy na dysku pod losową nazwą; typ rozpoznajemy po zawartości pliku.
 * Plik nie ma już EXIF (przeglądarka zmniejsza zdjęcie), ale datę zrobienia i GPS odczytane
 * wcześniej zapisujemy w bazie: służą do ułożenia albumu w czasie i do mapy wspomnień.
 * Zdjęcie wysłane, ale niedodane do żadnego wpisu, jest kasowane po 6 godzinach.
 */
import "server-only";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { db, tx, UPLOAD_DIR } from "@/server/db";
import { access } from "@/server/trips";
import { diaryInput, PHOTO_NAME } from "@/lib/validate";
import { uid } from "@/lib/util";
import type { DiaryEntry, PhotoMeta } from "@/types/trip";

export const MAX_PHOTO_BYTES = 12 * 1024 * 1024;
const MAX_PHOTOS_PER_USER = 5000;
const MAX_ENTRIES_PER_USER = 10_000;
const GRACE_MS = 6 * 3600_000;

export const PHOTO_TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };

function detectImage(b: Uint8Array): string | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return "gif";
  const ascii = (from: number, to: number) => String.fromCharCode(...b.slice(from, to));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  return null;
}

// ---------- Zdjęcia ----------

export function savePhoto(userId: string, bytes: Uint8Array, meta: PhotoMeta): { ok: true; name: string } | { ok: false; error: string } {
  if (bytes.length > MAX_PHOTO_BYTES) return { ok: false, error: "Zdjęcie jest za duże (maks. 12 MB)" };
  const ext = detectImage(bytes);
  if (!ext) return { ok: false, error: "To nie jest zdjęcie JPG, PNG, WebP ani GIF" };
  const count = (db().prepare("SELECT COUNT(*) AS n FROM diary_photos WHERE user_id = ?").get(userId) as { n: number }).n;
  if (count >= MAX_PHOTOS_PER_USER) return { ok: false, error: "Osiągnięto limit zdjęć" };
  const name = `${randomBytes(16).toString("hex")}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), bytes, { flag: "wx" });
  db()
    .prepare("INSERT INTO diary_photos (name, user_id, entry_id, created_at, lat, lng, taken_at) VALUES (?, ?, NULL, ?, ?, ?, ?)")
    .run(name, userId, Date.now(), meta.lat, meta.lng, meta.takenAt);
  return { ok: true, name };
}

/** Plik zdjęcia, jeśli należy do użytkownika. */
export function photoFile(name: string, userId: string): { file: string; type: string } | null {
  if (!PHOTO_NAME.test(name)) return null;
  if (!db().prepare("SELECT 1 FROM diary_photos WHERE name = ? AND user_id = ?").get(name, userId)) return null;
  const file = path.join(UPLOAD_DIR, name);
  return fs.existsSync(file) ? { file, type: PHOTO_TYPES[name.split(".").pop()!] } : null;
}

function removeFiles(names: string[]): void {
  for (const name of names) {
    if (!PHOTO_NAME.test(name)) continue;
    db().prepare("DELETE FROM diary_photos WHERE name = ?").run(name);
    fs.rm(path.join(UPLOAD_DIR, name), { force: true }, () => {});
  }
}

/** Zdjęcia porzucone (wysłane, ale nigdy nie dodane do wpisu). */
function cleanupOrphans(userId: string): void {
  const rows = db().prepare("SELECT name FROM diary_photos WHERE user_id = ? AND entry_id IS NULL AND created_at < ?").all(userId, Date.now() - GRACE_MS) as { name: string }[];
  removeFiles(rows.map((r) => r.name));
}

// ---------- Wpisy ----------

interface Row {
  id: string;
  trip_id: string | null;
  date: string;
  data: string;
  created_at: string;
  updated_at: string;
}

function toEntry(r: Row): DiaryEntry | null {
  try {
    const d = diaryInput(JSON.parse(r.data));
    if (!d) return null;
    return { ...d, id: r.id, date: r.date, tripId: r.trip_id, createdAt: r.created_at, updatedAt: r.updated_at };
  } catch {
    return null;
  }
}

export function listEntries(userId: string): DiaryEntry[] {
  const rows = db().prepare("SELECT id, trip_id, date, data, created_at, updated_at FROM diary_entries WHERE user_id = ? ORDER BY date DESC, created_at DESC").all(userId) as unknown as Row[];
  return rows.map(toEntry).filter((e): e is DiaryEntry => !!e);
}

/** Data i GPS zdjęć użytych we wpisach użytkownika (tylko te, które je mają). */
export function photoMeta(userId: string): Record<string, PhotoMeta> {
  const rows = db()
    .prepare("SELECT name, lat, lng, taken_at FROM diary_photos WHERE user_id = ? AND entry_id IS NOT NULL AND (taken_at IS NOT NULL OR lat IS NOT NULL)")
    .all(userId) as { name: string; lat: number | null; lng: number | null; taken_at: string | null }[];
  const out: Record<string, PhotoMeta> = {};
  for (const r of rows) out[r.name] = { takenAt: r.taken_at, lat: r.lat, lng: r.lng };
  return out;
}

/** Metadane zdjęcia przysłane przez przeglądarkę: niezaufane, więc sprawdzamy zakresy i format. */
export function cleanPhotoMeta(raw: { lat?: unknown; lng?: unknown; takenAt?: unknown }): PhotoMeta {
  const n = (v: unknown, lim: number) => {
    const x = typeof v === "string" && v.trim() ? Number(v) : NaN;
    return Number.isFinite(x) && Math.abs(x) <= lim ? Math.round(x * 1e6) / 1e6 : null;
  };
  let lat = n(raw.lat, 90);
  let lng = n(raw.lng, 180);
  if (lat === null || lng === null) lat = lng = null;
  const t = typeof raw.takenAt === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(raw.takenAt) && !isNaN(Date.parse(raw.takenAt)) ? raw.takenAt : null;
  return { lat, lng, takenAt: t };
}

export type EntryResult = { ok: true; entry: DiaryEntry } | { ok: false; status: number; error: string };

/** Tworzy (id = null) albo zmienia wpis. */
export function saveEntry(userId: string, id: string | null, raw: unknown): EntryResult {
  const input = diaryInput(raw);
  if (!input) return { ok: false, status: 422, error: "Wpis potrzebuje tytułu, treści albo zdjęcia" };
  // Podróż można przypisać tylko taką, do której użytkownik ma dostęp.
  if (input.tripId && !access(input.tripId, userId)) input.tripId = null;
  return tx(() => {
    const now = new Date().toISOString();
    let entryId = id;
    let createdAt = now;
    if (entryId) {
      const row = db().prepare("SELECT created_at FROM diary_entries WHERE id = ? AND user_id = ?").get(entryId, userId) as { created_at: string } | undefined;
      if (!row) return { ok: false, status: 404, error: "Nie ma takiego wpisu" } as const;
      createdAt = row.created_at;
    } else {
      const n = (db().prepare("SELECT COUNT(*) AS n FROM diary_entries WHERE user_id = ?").get(userId) as { n: number }).n;
      if (n >= MAX_ENTRIES_PER_USER) return { ok: false, status: 429, error: "Osiągnięto limit wpisów" } as const;
      entryId = uid("diary");
    }
    // Do wpisu trafiają tylko własne zdjęcia, niezajęte przez inny wpis.
    const photos = input.photos.filter((p) => {
      const r = db().prepare("SELECT entry_id FROM diary_photos WHERE name = ? AND user_id = ?").get(p, userId) as { entry_id: string | null } | undefined;
      return r && (r.entry_id === null || r.entry_id === entryId);
    });
    const data = JSON.stringify({ ...input, photos });
    if (id) db().prepare("UPDATE diary_entries SET trip_id = ?, date = ?, data = ?, updated_at = ? WHERE id = ?").run(input.tripId, input.date, data, now, entryId);
    else db().prepare("INSERT INTO diary_entries (id, user_id, trip_id, date, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(entryId, userId, input.tripId, input.date, data, now, now);
    // Zdjęcia usunięte z wpisu kasujemy, nowe przypinamy do wpisu.
    const old = (db().prepare("SELECT name FROM diary_photos WHERE entry_id = ?").all(entryId) as { name: string }[]).map((r) => r.name);
    removeFiles(old.filter((n) => !photos.includes(n)));
    for (const p of photos) db().prepare("UPDATE diary_photos SET entry_id = ? WHERE name = ?").run(entryId, p);
    cleanupOrphans(userId);
    return { ok: true, entry: { ...input, photos, id: entryId!, createdAt, updatedAt: now } } as const;
  });
}

export function deleteEntry(userId: string, id: string): boolean {
  return tx(() => {
    const res = db().prepare("DELETE FROM diary_entries WHERE id = ? AND user_id = ?").run(id, userId);
    if (!res.changes) return false;
    removeFiles((db().prepare("SELECT name FROM diary_photos WHERE entry_id = ?").all(id) as { name: string }[]).map((r) => r.name));
    return true;
  });
}

/** Przy usuwaniu konta: wszystkie pliki zdjęć użytkownika. */
export function deleteAllPhotos(userId: string): void {
  removeFiles((db().prepare("SELECT name FROM diary_photos WHERE user_id = ?").all(userId) as { name: string }[]).map((r) => r.name));
}
