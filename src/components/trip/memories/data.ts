/**
 * Dane wspomnień podróży: wpisy i zdjęcia w kolejności chronologicznej, miejsca na mapie
 * oraz wejście dla filmu, GIF-a i plakatu. Czyste funkcje, bez Reacta.
 */
import { photoUrl } from "@/components/diary/photos";
import { dayColor } from "@/lib/catalog";
import type { LatLng } from "@/lib/media/map";
import type { PosterInput } from "@/lib/media/poster";
import type { MapStop, SlideshowInput } from "@/lib/media/slideshow";
import { daysWord, distanceKm, formatDay, formatRange, plural } from "@/lib/util";
import type { DiaryEntry, PhotoMeta, Trip } from "@/types/trip";

interface MemoryPhoto {
  name: string;
  entry: DiaryEntry;
  meta?: PhotoMeta;
  dayIndex: number;
}

export interface TripMemories {
  /** Od najstarszego. */
  entries: DiaryEntry[];
  /** Kolejność: wpisy chronologicznie, w ramach wpisu kolejność ustawiona przez użytkownika. */
  photos: MemoryPhoto[];
  /** Numer dnia wyjazdu (od 0) dla wpisu; -1 = poza datami podróży. */
  dayOf: (e: DiaryEntry) => number;
}

const dayIndexOf = (trip: Trip, date: string) => trip.days.findIndex((d) => d.date === date);

export function tripMemories(trip: Trip, entries: DiaryEntry[], meta: Record<string, PhotoMeta>): TripMemories {
  const list = entries.filter((e) => e.tripId === trip.id).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  const photos = list.flatMap((entry) => {
    const dayIndex = dayIndexOf(trip, entry.date);
    return entry.photos.map((name) => ({ name, entry, meta: meta[name], dayIndex }));
  });
  return { entries: list, photos, dayOf: (e) => dayIndexOf(trip, e.date) };
}

const hasGps = (m?: PhotoMeta): m is PhotoMeta & { lat: number; lng: number } => !!m && m.lat !== null && m.lng !== null;

export interface MemoryPlace extends LatLng {
  key: string;
  photos: string[];
  entries: DiaryEntry[];
  dayIndex: number;
}

/**
 * Miejsca wspomnień: zdjęcia z GPS w swoich punktach, a zdjęcia bez GPS (i wpisy bez zdjęć)
 * w miejscu wpisanym we wpisie. Punkty bliżej niż ~100 m łączymy. Kolejność = chronologia.
 */
export function memoryPlaces(mem: TripMemories): MemoryPlace[] {
  const out = new Map<string, MemoryPlace>();
  const add = (lat: number, lng: number, entry: DiaryEntry, photos: string[], dayIndex: number) => {
    const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
    let p = out.get(key);
    if (!p) {
      p = { key, lat, lng, photos: [], entries: [], dayIndex };
      out.set(key, p);
    }
    for (const ph of photos) if (!p.photos.includes(ph)) p.photos.push(ph);
    if (!p.entries.includes(entry)) p.entries.push(entry);
  };
  for (const entry of mem.entries) {
    const dayIndex = mem.dayOf(entry);
    const withGps = mem.photos.filter((p) => p.entry === entry && hasGps(p.meta));
    withGps.sort((a, b) => (a.meta!.takenAt ?? "").localeCompare(b.meta!.takenAt ?? ""));
    for (const p of withGps) add(p.meta!.lat!, p.meta!.lng!, entry, [p.name], p.dayIndex);
    const rest = entry.photos.filter((n) => !withGps.some((p) => p.name === n));
    if (entry.place && (rest.length || !withGps.length)) add(entry.place.lat, entry.place.lng, entry, rest, dayIndex);
  }
  return [...out.values()];
}

const tripCenter = (trip: Trip): LatLng | null => (trip.lat !== null && trip.lng !== null ? { lat: trip.lat, lng: trip.lng } : null);
const subtitle = (trip: Trip) => [[trip.destination, trip.country].filter(Boolean).join(", "), formatRange(trip.startDate, trip.endDate)].filter(Boolean).join(" · ");

/** Przystanki z planu (dzień po dniu), jeśli plan ma miejsca. */
function planStops(trip: Trip): MapStop[] {
  return trip.days.flatMap((d, di) => d.items.filter((i) => i.place).map((i) => ({ lat: i.place!.lat, lng: i.place!.lng, color: dayColor(di), label: String(di + 1) })));
}

export function slideshowInput(trip: Trip, mem: TripMemories, selected: Set<string>): SlideshowInput {
  const chosen = mem.photos.filter((p) => selected.has(p.name));
  const days: SlideshowInput["days"] = [];
  for (const p of chosen) {
    const date = p.entry.date;
    let day = days.at(-1);
    const label = p.dayIndex >= 0 ? `Dzień ${p.dayIndex + 1} · ${formatDay(date, true)}` : formatDay(date, true);
    if (!day || day.label !== label) {
      const planTitle = p.dayIndex >= 0 ? trip.days[p.dayIndex].title : "";
      day = { label, title: planTitle || p.entry.title || formatDay(date, true), color: dayColor(p.dayIndex), photos: [] };
      days.push(day);
    }
    const place = p.entry.place?.name ?? "";
    day.photos.push({
      url: photoUrl(p.name),
      caption: p.entry.title || place,
      sub: [p.entry.title ? place : "", formatDay(date, true)].filter(Boolean).join(" · "),
    });
  }
  const places = memoryPlaces(mem);
  const stops: MapStop[] = places.length ? places.map((p) => ({ lat: p.lat, lng: p.lng, color: dayColor(p.dayIndex), label: p.dayIndex >= 0 ? String(p.dayIndex + 1) : "" })) : planStops(trip);
  const nDays = new Set(chosen.map((p) => p.entry.date)).size;
  return {
    title: trip.title,
    subtitle: subtitle(trip),
    days,
    stops,
    mapCenter: tripCenter(trip),
    outro: [daysWord(nDays || trip.days.length), plural(chosen.length, ["zdjęcie", "zdjęcia", "zdjęć"]), places.length ? plural(places.length, ["miejsce", "miejsca", "miejsc"]) : ""].filter(Boolean).join(" · "),
  };
}

const routeKm = (stops: LatLng[]) => stops.slice(1).reduce((s, p, i) => s + distanceKm(stops[i], p), 0);

/** Plakat z trasą z planu podróży. */
export function planPosterInput(trip: Trip): PosterInput {
  const days = trip.days.map((d, i) => ({
    label: `Dzień ${i + 1}${d.title ? `: ${d.title}` : ""}`,
    color: dayColor(i),
    stops: d.items.filter((x) => x.place).map((x) => ({ lat: x.place!.lat, lng: x.place!.lng })),
  }));
  const n = days.reduce((s, d) => s + d.stops.length, 0);
  const km = days.reduce((s, d) => s + routeKm(d.stops), 0);
  return {
    title: trip.title,
    subtitle: subtitle(trip),
    stats: [daysWord(trip.days.length), plural(n, ["miejsce", "miejsca", "miejsc"]), km >= 1 ? `ok. ${Math.round(km)} km tras` : ""].filter(Boolean),
    days,
    center: tripCenter(trip),
  };
}

/** Plakat z miejscami ze wspomnień (zdjęcia z GPS i miejsca wpisów). */
export function memoryPosterInput(trip: Trip, mem: TripMemories): PosterInput {
  const places = memoryPlaces(mem);
  const byDay = new Map<number, LatLng[]>();
  for (const p of places) (byDay.get(p.dayIndex) ?? byDay.set(p.dayIndex, []).get(p.dayIndex)!).push(p);
  const days = [...byDay.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([i, stops]) => ({ label: i >= 0 ? `Dzień ${i + 1}${trip.days[i].title ? `: ${trip.days[i].title}` : ""}` : "Poza datami", color: dayColor(i), stops }));
  return {
    title: trip.title,
    subtitle: subtitle(trip),
    stats: [daysWord(new Set(mem.entries.map((e) => e.date)).size || trip.days.length), plural(mem.photos.length, ["zdjęcie", "zdjęcia", "zdjęć"]), plural(places.length, ["miejsce", "miejsca", "miejsc"])],
    days,
    center: tripCenter(trip),
  };
}
