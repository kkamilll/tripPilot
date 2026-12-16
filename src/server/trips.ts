/** Operacje na podróżach w bazie — każdy zapis przechodzi przez tę samą walidację co import z pliku. */
import "server-only";
import { store } from "@/server/db";
import { LIMITS, trip as normalizeTrip } from "@/lib/validate";
import type { Trip } from "@/types/trip";

export function listTrips(): Trip[] {
  const out: Trip[] = [];
  for (const row of store().list()) {
    try {
      const t = normalizeTrip(JSON.parse(row.data));
      if (t) out.push(t);
    } catch {
      // uszkodzony rekord pomijamy (nie blokuje reszty)
    }
  }
  return out;
}

/** Zwraca zapisaną (znormalizowaną) podróż albo null, gdy dane są niepoprawne. */
export function saveTrip(raw: unknown, id?: string): Trip | null {
  const t = normalizeTrip(raw);
  if (!t || (id && t.id !== id)) return null;
  if (!id && store().list().length >= LIMITS.trips && !store().list().some((r) => r.id === t.id)) return null;
  store().upsert(t.id, JSON.stringify(t));
  return t;
}

export function deleteTrip(id: string): void {
  store().remove(id);
}

export function deleteAllTrips(): void {
  store().removeAll();
}
