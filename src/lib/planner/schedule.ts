/** Wpasowywanie nowych punktów w plan: bez duplikatów i bez nakładania się godzin. */
import { sortByTime, timeToMin } from "@/lib/util";
import type { ItineraryItem } from "@/types/trip";

const SLOTS = ["09:00", "10:30", "12:00", "13:30", "15:00", "16:30", "18:00", "19:30"];
const MIN_GAP = 60;
/** Punkt trafiający dokładnie w swój termin może zapełnić dzień do HARD; przesuwany tylko do SOFT. */
const SOFT_MAX = 5;
const HARD_MAX = 8;

const key = (t: string) => t.trim().toLowerCase();

export function fitIntoSchedule(existing: ItineraryItem[], incoming: ItineraryItem[], days: number): ItineraryItem[] {
  const total = Math.max(1, days);
  const titles = new Set(existing.map((i) => key(i.title)));
  const taken = new Map<number, number[]>();
  const occupy = (day: number, min: number) => taken.set(day, [...(taken.get(day) ?? []), min]);
  existing.forEach((i) => occupy(i.day, timeToMin(i.time)));
  const free = (day: number, min: number, cap: number) => {
    const list = taken.get(day) ?? [];
    return list.length < cap && list.every((t) => Math.abs(t - min) >= MIN_GAP);
  };

  const out: ItineraryItem[] = [];
  for (const item of incoming) {
    if (titles.has(key(item.title))) continue;
    const preferred = Math.min(Math.max(1, item.day), total);
    const want = timeToMin(item.time);
    const candidates = [
      item.time,
      ...SLOTS.filter((s) => timeToMin(s) > want),
      ...SLOTS.filter((s) => timeToMin(s) < want).reverse(),
    ];
    let placed: { day: number; time: string } | null = null;
    for (let k = 0; k < total && !placed; k++) {
      const day = ((preferred - 1 + k) % total) + 1;
      const t = candidates.find((c) => free(day, timeToMin(c), k === 0 && c === item.time ? HARD_MAX : SOFT_MAX));
      if (t) placed = { day, time: t };
    }
    if (!placed) continue;
    titles.add(key(item.title));
    occupy(placed.day, timeToMin(placed.time));
    out.push({ ...item, ...placed });
  }
  return sortByTime(out);
}

/** Dni do zaplanowania: wskazany albo najmniej zapełnione (max `max`), rosnąco. */
export function pickDays(itinerary: ItineraryItem[], days: number, target: number | undefined, max: number): number[] {
  if (target) return [Math.min(Math.max(1, target), Math.max(1, days))];
  const count = (d: number) => itinerary.filter((i) => i.day === d).length;
  return Array.from({ length: Math.max(1, days) }, (_, i) => i + 1)
    .sort((a, b) => count(a) - count(b) || a - b)
    .slice(0, max)
    .sort((a, b) => a - b);
}

export function emptyDays(itinerary: ItineraryItem[], days: number): number[] {
  return Array.from({ length: days }, (_, i) => i + 1).filter((d) => !itinerary.some((i) => i.day === d));
}

/** Kolejność „najbliższy następny”, żeby dzień nie skakał po mieście. */
export function orderByProximity<T extends { lat: number; lng: number }>(items: T[]): T[] {
  if (items.length <= 2) return items;
  const rest = [...items];
  const out = [rest.shift()!];
  while (rest.length) {
    const last = out[out.length - 1];
    const cos = Math.cos((last.lat * Math.PI) / 180);
    let best = 0;
    let bestD = Infinity;
    rest.forEach((p, i) => {
      const d = (p.lat - last.lat) ** 2 + ((p.lng - last.lng) * cos) ** 2;
      if (d < bestD) [best, bestD] = [i, d];
    });
    out.push(rest.splice(best, 1)[0]);
  }
  return out;
}
