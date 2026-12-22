/**
 * Zdjęcia z dziennika podróży: zapis na dysku (data/uploads) z losową nazwą.
 * Typ pliku rozpoznajemy po jego zawartości (nagłówku), nie po nazwie ani deklaracji przeglądarki.
 * Zdjęcie widzą tylko osoby z dostępem do podróży, do której należy.
 */
import "server-only";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { db, UPLOAD_DIR } from "@/server/db";
import { PHOTO_NAME } from "@/lib/validate";
import type { Trip } from "@/types/trip";

export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const MAX_PHOTOS_PER_TRIP = 2000;
/** Świeże zdjęcie, jeszcze niedodane do żadnego wpisu, nie jest kasowane przez tyle czasu. */
const GRACE_MS = 6 * 3600_000;

export const PHOTO_TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };

export function detectImage(b: Uint8Array): keyof typeof PHOTO_TYPES | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return "gif";
  const ascii = (from: number, to: number) => String.fromCharCode(...b.slice(from, to));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  return null;
}

export type SavePhotoResult = { ok: true; name: string } | { ok: false; error: string };

export function savePhoto(tripId: string, userId: string, bytes: Uint8Array): SavePhotoResult {
  if (bytes.length > MAX_PHOTO_BYTES) return { ok: false, error: "Zdjęcie jest za duże (maks. 10 MB)" };
  const ext = detectImage(bytes);
  if (!ext) return { ok: false, error: "To nie jest zdjęcie JPG, PNG, WebP ani GIF" };
  const count = (db().prepare("SELECT COUNT(*) AS n FROM photos WHERE trip_id = ?").get(tripId) as { n: number }).n;
  if (count >= MAX_PHOTOS_PER_TRIP) return { ok: false, error: "Za dużo zdjęć w tej podróży" };
  const name = `${randomBytes(16).toString("hex")}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), bytes, { flag: "wx" });
  db().prepare("INSERT INTO photos (name, trip_id, user_id, created_at) VALUES (?, ?, ?, ?)").run(name, tripId, userId, Date.now());
  return { ok: true, name };
}

/** Plik zdjęcia, jeśli użytkownik ma dostęp do podróży, do której ono należy. */
export function photoFile(name: string, userId: string): { file: string; type: string } | null {
  if (!PHOTO_NAME.test(name)) return null;
  const row = db()
    .prepare(
      "SELECT p.name FROM photos p JOIN trips t ON t.id = p.trip_id WHERE p.name = ? AND (t.owner_id = ? OR EXISTS (SELECT 1 FROM trip_members m WHERE m.trip_id = t.id AND m.user_id = ?))"
    )
    .get(name, userId, userId);
  if (!row) return null;
  const file = path.join(UPLOAD_DIR, name);
  return fs.existsSync(file) ? { file, type: PHOTO_TYPES[name.split(".").pop()!] } : null;
}

/** Zdjęcia podróży, których nie ma już w żadnym wpisie dziennika (i nie są świeże). */
export function unusedPhotos(tripId: string, t: Trip): string[] {
  const used = new Set(t.diary.flatMap((e) => e.photos));
  const rows = db().prepare("SELECT name FROM photos WHERE trip_id = ? AND created_at < ?").all(tripId, Date.now() - GRACE_MS) as { name: string }[];
  return rows.map((r) => r.name).filter((n) => !used.has(n));
}

export function removePhotoFiles(names: string[]): void {
  for (const name of names) {
    if (!PHOTO_NAME.test(name)) continue;
    db().prepare("DELETE FROM photos WHERE name = ?").run(name);
    fs.rm(path.join(UPLOAD_DIR, name), { force: true }, () => {});
  }
}
