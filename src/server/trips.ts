/**
 * Podróże w bazie, z kontrolą dostępu: właściciel może wszystko, członek (dołączył przez
 * zaproszenie) może czytać i edytować, ale nie usuwa podróży ani nie zaprasza innych.
 * Każdy zapis przechodzi przez tę samą walidację co import z pliku.
 */
import "server-only";
import { randomBytes } from "node:crypto";
import { db, tx } from "@/server/db";
import { removePhotoFiles, unusedPhotos } from "@/server/photos";
import { LIMITS, trip as normalizeTrip } from "@/lib/validate";
import { uid } from "@/lib/util";
import type { Trip, TripMeta } from "@/types/trip";

interface Row {
  id: string;
  data: string;
  owner_id: string | null;
  owner_name: string | null;
  rev: number;
  invite_token: string | null;
}

export type Access = "owner" | "member" | null;

export function access(tripId: string, userId: string): Access {
  const row = db().prepare("SELECT owner_id FROM trips WHERE id = ?").get(tripId) as { owner_id: string | null } | undefined;
  if (!row) return null;
  if (row.owner_id === userId) return "owner";
  const m = db().prepare("SELECT 1 FROM trip_members WHERE trip_id = ? AND user_id = ?").get(tripId, userId);
  return m ? "member" : null;
}

const exists = (id: string) => !!db().prepare("SELECT 1 FROM trips WHERE id = ?").get(id);

function membersOf(ids: string[]): Map<string, { id: string; name: string }[]> {
  const out = new Map<string, { id: string; name: string }[]>();
  if (!ids.length) return out;
  const rows = db()
    .prepare(`SELECT m.trip_id, u.id, u.name FROM trip_members m JOIN users u ON u.id = m.user_id WHERE m.trip_id IN (${ids.map(() => "?").join(",")}) ORDER BY m.joined_at`)
    .all(...ids) as { trip_id: string; id: string; name: string }[];
  for (const r of rows) (out.get(r.trip_id) ?? out.set(r.trip_id, []).get(r.trip_id)!).push({ id: r.id, name: r.name });
  return out;
}

function meta(r: Row, userId: string, members: { id: string; name: string }[]): TripMeta {
  const role = r.owner_id === userId ? "owner" : "member";
  return {
    role,
    owner: { id: r.owner_id ?? "", name: r.owner_name ?? "?" },
    members,
    invite: role === "owner" ? r.invite_token : null,
    rev: r.rev,
  };
}

const SELECT = "SELECT t.id, t.data, t.owner_id, u.name AS owner_name, t.rev, t.invite_token FROM trips t LEFT JOIN users u ON u.id = t.owner_id";

/** Podróże użytkownika: własne i te, do których dołączył. */
export function listTrips(userId: string): { trips: Trip[]; meta: Record<string, TripMeta> } {
  const rows = db()
    .prepare(`${SELECT} WHERE t.owner_id = ? OR t.id IN (SELECT trip_id FROM trip_members WHERE user_id = ?) ORDER BY t.updated_at DESC`)
    .all(userId, userId) as unknown as Row[];
  const members = membersOf(rows.map((r) => r.id));
  const trips: Trip[] = [];
  const metaMap: Record<string, TripMeta> = {};
  for (const r of rows) {
    try {
      const t = normalizeTrip(JSON.parse(r.data));
      if (!t) continue;
      trips.push(t);
      metaMap[t.id] = meta(r, userId, members.get(r.id) ?? []);
    } catch {
      // uszkodzony rekord pomijamy (nie blokuje reszty)
    }
  }
  return { trips, meta: metaMap };
}

export function getTrip(id: string, userId: string): { trip: Trip; meta: TripMeta } | null {
  const r = db().prepare(`${SELECT} WHERE t.id = ?`).get(id) as Row | undefined;
  if (!r || !access(id, userId)) return null;
  const t = normalizeTrip(JSON.parse(r.data));
  return t ? { trip: t, meta: meta(r, userId, membersOf([id]).get(id) ?? []) } : null;
}

const ownedCount = (userId: string) => (db().prepare("SELECT COUNT(*) AS n FROM trips WHERE owner_id = ?").get(userId) as { n: number }).n;

export type SaveResult =
  | { ok: true; trip: Trip; rev: number }
  | { ok: false; status: 403 | 409 | 422 | 429; error: string; current?: { trip: Trip; meta: TripMeta } };

/**
 * Zapis jednej podróży.
 *  - nowa podróż: zapisuje się jako własność użytkownika,
 *  - istniejąca: tylko właściciel lub członek; `baseRev` musi zgadzać się z wersją w bazie,
 *    inaczej 409 (ktoś inny zmienił ją w międzyczasie) i odsyłamy aktualną wersję.
 */
export function saveTrip(raw: unknown, id: string, userId: string, baseRev?: number): SaveResult {
  const t = normalizeTrip(raw);
  if (!t || t.id !== id) return { ok: false, status: 422, error: "Niepoprawne dane podróży" };
  return tx(() => {
    const row = db().prepare("SELECT owner_id, rev, data FROM trips WHERE id = ?").get(id) as { owner_id: string | null; rev: number; data: string } | undefined;
    const now = new Date().toISOString();
    if (!row) {
      if (ownedCount(userId) >= LIMITS.trips) return { ok: false, status: 429, error: "Osiągnięto limit podróży" } as const;
      db().prepare("INSERT INTO trips (id, data, updated_at, owner_id, rev) VALUES (?, ?, ?, ?, 1)").run(id, JSON.stringify(t), now, userId);
      return { ok: true, trip: t, rev: 1 } as const;
    }
    if (!access(id, userId)) return { ok: false, status: 403, error: "Brak dostępu do tej podróży" } as const;
    if (baseRev !== undefined && baseRev !== row.rev) {
      const current = getTrip(id, userId);
      return { ok: false, status: 409, error: "Ktoś inny zmienił tę podróż", ...(current ? { current } : {}) } as const;
    }
    const rev = row.rev + 1;
    db().prepare("UPDATE trips SET data = ?, updated_at = ?, rev = ? WHERE id = ?").run(JSON.stringify(t), now, rev, id);
    // Zdjęcia usunięte z dziennika kasujemy z dysku.
    removePhotoFiles(unusedPhotos(id, t));
    return { ok: true, trip: t, rev } as const;
  });
}

/** Import wielu podróży naraz. Gdy ID jest zajęte (np. cudza podróż), dostaje nowe. */
export function importTrips(list: unknown[], userId: string): number {
  let saved = 0;
  for (const raw of list) {
    const t = normalizeTrip(raw);
    if (!t) continue;
    if (exists(t.id)) t.id = uid("trip");
    if (saveTrip(t, t.id, userId).ok) saved++;
  }
  return saved;
}

/** Właściciel usuwa podróż (razem ze zdjęciami); członek tylko z niej wychodzi. */
export function deleteOrLeave(id: string, userId: string): "deleted" | "left" | null {
  const a = access(id, userId);
  if (a === "owner") {
    const photos = (db().prepare("SELECT name FROM photos WHERE trip_id = ?").all(id) as { name: string }[]).map((p) => p.name);
    tx(() => {
      db().prepare("DELETE FROM photos WHERE trip_id = ?").run(id);
      db().prepare("DELETE FROM trips WHERE id = ?").run(id);
    });
    removePhotoFiles(photos);
    return "deleted";
  }
  if (a === "member") {
    db().prepare("DELETE FROM trip_members WHERE trip_id = ? AND user_id = ?").run(id, userId);
    return "left";
  }
  return null;
}

/** „Usuń wszystko”: własne podróże znikają, z cudzych użytkownik wychodzi. */
export function deleteAllForUser(userId: string): void {
  const own = db().prepare("SELECT id FROM trips WHERE owner_id = ?").all(userId) as { id: string }[];
  for (const r of own) deleteOrLeave(r.id, userId);
  db().prepare("DELETE FROM trip_members WHERE user_id = ?").run(userId);
}

// ---------- Zaproszenia ----------

/** Nowy link z zaproszeniem (poprzedni przestaje działać). Tylko właściciel. */
export function createInvite(id: string, userId: string): string | null {
  if (access(id, userId) !== "owner") return null;
  const token = randomBytes(18).toString("base64url");
  db().prepare("UPDATE trips SET invite_token = ? WHERE id = ?").run(token, id);
  return token;
}

export function revokeInvite(id: string, userId: string): boolean {
  if (access(id, userId) !== "owner") return false;
  db().prepare("UPDATE trips SET invite_token = NULL WHERE id = ?").run(id);
  return true;
}

const validToken = (token: string) => /^[A-Za-z0-9_-]{16,64}$/.test(token);

/** Podgląd podróży z zaproszenia (bez logowania): tylko podstawowe informacje. */
export function invitePreview(token: string) {
  if (!validToken(token)) return null;
  const r = db().prepare(`${SELECT} WHERE t.invite_token = ?`).get(token) as Row | undefined;
  if (!r) return null;
  const t = normalizeTrip(JSON.parse(r.data));
  if (!t) return null;
  return {
    id: t.id,
    title: t.title,
    destination: t.destination,
    country: t.country,
    emoji: t.emoji,
    coverGradient: t.coverGradient,
    startDate: t.startDate,
    endDate: t.endDate,
    ownerName: r.owner_name ?? "?",
  };
}

export function acceptInvite(token: string, userId: string): { tripId: string; status: "joined" | "already" | "owner" } | null {
  if (!validToken(token)) return null;
  const r = db().prepare("SELECT id, owner_id FROM trips WHERE invite_token = ?").get(token) as { id: string; owner_id: string } | undefined;
  if (!r) return null;
  if (r.owner_id === userId) return { tripId: r.id, status: "owner" };
  const res = db().prepare("INSERT OR IGNORE INTO trip_members (trip_id, user_id, joined_at) VALUES (?, ?, ?)").run(r.id, userId, new Date().toISOString());
  return { tripId: r.id, status: res.changes ? "joined" : "already" };
}

/**
 * Właściciel usuwa osobę z podróży. Jeśli był aktywny link z zaproszeniem, dostaje nowy,
 * bo usunięta osoba zna stary i mogłaby od razu dołączyć ponownie.
 */
export function removeMember(id: string, ownerId: string, memberId: string): boolean {
  if (access(id, ownerId) !== "owner") return false;
  tx(() => {
    db().prepare("DELETE FROM trip_members WHERE trip_id = ? AND user_id = ?").run(id, memberId);
    db().prepare("UPDATE trips SET invite_token = ? WHERE id = ? AND invite_token IS NOT NULL").run(randomBytes(18).toString("base64url"), id);
  });
  return true;
}
