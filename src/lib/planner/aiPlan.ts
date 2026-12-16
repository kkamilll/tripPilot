/**
 * Plan dnia od modelu AI. Model zwraca JSON (zabytki, uliczki, restauracje, bary),
 * a każde miejsce jest potem szukane w OpenStreetMap:
 *  - znalezione w pobliżu celu → prawdziwa pinezka,
 *  - nieznalezione → zostaje z ostrzeżeniem (AI potrafi pomylić lub wymyślić lokal).
 */
import { searchPlaces, type Place } from "@/lib/api/geocode";
import { findSpots } from "@/lib/api/overpass";
import { findAttractions } from "@/lib/api/wikipedia";
import { structured, type Schema } from "@/lib/api/llm";
import { describeWeather, getForecast } from "@/lib/api/weather";
import { ACTIVITY_CATEGORIES, TRIP_TYPES, WEATHER_TYPES } from "@/lib/catalog";
import { dayLabel, distanceKm, sortByTime, uid } from "@/lib/util";
import { itineraryItem, num, text } from "@/lib/validate";
import type { AISettings, ActivityCategory, ItineraryItem, Trip, TripType } from "@/types/trip";

export const UNVERIFIED_NOTE = "⚠️ Nie znalazłem tego miejsca na mapie, sprawdź przed wizytą, czy nadal działa.";

const CATEGORIES = Object.keys(ACTIVITY_CATEGORIES) as ActivityCategory[];

const SCHEMA: Schema = {
  type: "object",
  properties: {
    days: {
      type: "array",
      items: {
        type: "object",
        properties: {
          day: { type: "integer" },
          area: { type: "string" },
          items: {
            type: "array",
            items: {
              type: "object",
              properties: {
                time: { type: "string" },
                title: { type: "string" },
                category: { type: "string", enum: CATEGORIES },
                searchQuery: { type: "string" },
                costPerPerson: { type: "number" },
                notes: { type: "string" },
              },
            },
          },
        },
      },
    },
  },
};

interface RawPlan {
  days?: { day?: unknown; area?: unknown; items?: Record<string, unknown>[] }[];
}

const STYLE: Record<TripType, string> = {
  "city-break":
    "Najważniejsze zabytki i punkty widokowe, klimatyczne uliczki, miejsca popularne w social mediach, targi i kawiarnie. Obiad i kolacja w konkretnych, dobrze ocenianych restauracjach z lokalną kuchnią (bez sieciówek i pułapek na turystów). Wieczorem dobry bar, winiarnia albo rooftop.",
  beach:
    "Najlepsze plaże i zatoczki, punkty widokowe na zachód słońca, nadmorskie uliczki. Konkretne restauracje z rybami i lokalną kuchnią, wieczorem beach bar.",
  mountains:
    "Szlaki dopasowane do pory roku i pogody (start szlaku w searchQuery), schroniska, punkty widokowe. Karczmy z regionalną kuchnią, wieczorem klimatyczny lokal albo termy.",
  roadtrip:
    "Przystanki w okolicy: punkty widokowe, małe miasteczka, popularne miejsca. Lokalne restauracje i kawiarnie po drodze, wieczorem lokal blisko noclegu.",
  winter: "Stoki i wyciągi, atrakcje zimowe, punkty widokowe. Restauracje i schroniska z regionalną kuchnią, après-ski wieczorem.",
  business:
    "W ciągu dnia tylko krótkie punkty (kawa rano, szybki lunch), wieczorem 1–2 miejsca na spacer, kolacja w polecanej restauracji i dobry bar.",
};

function prompt(trip: Trip, days: number[], forecast: string[]): string {
  const existing = trip.itinerary.map((i) => i.title).slice(0, 80);
  return `Jesteś doświadczonym lokalnym przewodnikiem. Ułóż plan podróży.

Cel: ${trip.destination}, ${trip.country}
Dni do zaplanowania: ${days.map((d) => `Dzień ${d}${trip.startDate ? ` (${dayLabel(trip.startDate, d)})` : ""}`).join(", ")}
Liczba osób: ${trip.travelers}
Styl: ${TRIP_TYPES[trip.tripType].label}
Pogoda: ${forecast.length ? forecast.join("; ") : WEATHER_TYPES[trip.weather].label}
Waluta: ${trip.currency}
Już w planie (NIE powtarzaj): ${existing.length ? existing.join("; ") : "nic"}

Zasady:
- Tylko prawdziwe, istniejące i działające miejsca, które dobrze znasz. Nie wymyślaj nazw.
- ${STYLE[trip.tripType]}
- Każdy dzień w 1–2 sąsiednich dzielnicach, kolejność pod spacer. Dzielnica w polu "area". Różne dni = różne okolice.
- 5–7 punktów dziennie, godziny HH:MM rosnąco, min. 60 minut odstępu. Uwzględnij dzień tygodnia i pogodę.
- "title": oryginalna nazwa miejsca (dla lokali dokładna nazwa szyldu).
- "searchQuery": nazwa + ulica + miasto, do wyszukania w OpenStreetMap.
- "category": jedna z ${CATEGORIES.join(", ")} (restauracje, kawiarnie i bary = food).
- "costPerPerson": koszt na osobę w ${trip.currency} (0 = darmowe).
- "notes": 1–2 zdania po polsku: dlaczego warto + praktyczna wskazówka.
- Tylko podane dni, numery dni dokładnie jak wyżej.`;
}

async function forecastLines(trip: Trip, days: number[]): Promise<string[]> {
  if (!trip.locationVerified || !trip.startDate) return [];
  try {
    const fc = await getForecast(trip.centerLat, trip.centerLng, trip.startDate, trip.endDate);
    const start = new Date(`${trip.startDate}T00:00:00`).getTime();
    return fc.flatMap((f) => {
      const day = Math.round((new Date(`${f.date}T00:00:00`).getTime() - start) / 86_400_000) + 1;
      if (!days.includes(day)) return [];
      const w = describeWeather(f.code);
      return [`Dzień ${day}: ${w.label}, ${f.tMin}–${f.tMax}°C${f.rain !== null ? `, deszcz ${f.rain}%` : ""}`];
    });
  } catch {
    return [];
  }
}

type Known = { key: string; lat: number; lng: number };

const normName = (v: string) =>
  v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9ąćęłńóśźż ]+/g, " ").replace(/\s+/g, " ").trim();

/** Miejsca już znane z mapy i Wikipedii (zwykle w cache) — dopasowanie nazw bez odpytywania geokodera. */
async function knownPlaces(trip: Trip): Promise<Known[]> {
  if (!trip.locationVerified) return [];
  const timeout = <T,>(p: Promise<T>, fb: T) => Promise.race([p.catch(() => fb), new Promise<T>((r) => setTimeout(() => r(fb), 15_000))]);
  const [spots, attrs] = await Promise.all([
    timeout(findSpots(trip.centerLat, trip.centerLng, 2500), []),
    timeout(findAttractions(trip.centerLat, trip.centerLng), []),
  ]);
  return [...spots.map((x) => ({ key: normName(x.name), lat: x.lat, lng: x.lng })), ...attrs.map((x) => ({ key: normName(x.title), lat: x.lat, lng: x.lng }))].filter((k) => k.key.length >= 4);
}

function matchKnown(known: Known[], title: string): Known | null {
  const t = normName(title);
  if (t.length < 4) return null;
  return known.find((k) => k.key === t) ?? known.find((k) => k.key.length >= 6 && (t.startsWith(`${k.key} `) || t.includes(` ${k.key}`) || k.key.startsWith(`${t} `))) ?? null;
}

async function locate(trip: Trip, known: Known[], title: string, queries: string[]): Promise<{ lat: number; lng: number } | null> {
  const hit = matchKnown(known, title);
  if (hit) return hit;
  const maxKm = trip.tripType === "roadtrip" || trip.tripType === "mountains" ? 80 : 30;
  const near = trip.locationVerified ? { lat: trip.centerLat, lng: trip.centerLng } : undefined;
  for (const q of queries.filter(Boolean)) {
    const results: Place[] = await searchPlaces(q, { limit: 3, near }).catch(() => []);
    const found = results.find((r) => !near || distanceKm(near, r) <= maxKm);
    if (found) return found;
  }
  return null;
}

export interface AIPlan {
  items: ItineraryItem[];
  areas: Record<number, string>;
  verified: number;
  unverified: number;
}

/**
 * Plan na dowolną liczbę dni: po 3 dni na jedno zapytanie (krótsze odpowiedzi = mniej błędów),
 * do 3 zapytań naraz, potem łączenie i usuwanie powtórzeń.
 */
export async function aiPlanAll(trip: Trip, settings: AISettings, days: number[], maxDay: number): Promise<AIPlan> {
  const chunks: number[][] = [];
  for (let i = 0; i < days.length; i += 3) chunks.push(days.slice(i, i + 3));
  const results: (AIPlan | Error)[] = new Array(chunks.length);
  let next = 0;
  const worker = async () => {
    while (next < chunks.length) {
      const k = next++;
      results[k] = await aiPlan(trip, settings, chunks[k], maxDay).catch((e: unknown) => (e instanceof Error ? e : new Error(String(e))));
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, chunks.length) }, worker));
  const ok = results.filter((r): r is AIPlan => !(r instanceof Error));
  if (!ok.length) throw results[0];
  const seen = new Set<string>();
  const merged: AIPlan = { items: [], areas: {}, verified: 0, unverified: 0 };
  for (const r of ok) {
    Object.assign(merged.areas, r.areas);
    for (const it of r.items) {
      const k = normName(it.title);
      if (seen.has(k)) continue;
      seen.add(k);
      merged.items.push(it);
      if (it.lat !== undefined) merged.verified++;
      else merged.unverified++;
    }
  }
  merged.items = sortByTime(merged.items);
  return merged;
}

export async function aiPlan(trip: Trip, settings: AISettings, days: number[], maxDay: number): Promise<AIPlan> {
  // Znane miejsca pobieramy równolegle z odpowiedzią modelu — gotowe, zanim model skończy.
  const knownP = knownPlaces(trip);
  const raw = await structured<RawPlan>(settings, prompt(trip, days, await forecastLines(trip, days)), SCHEMA);
  const known = await knownP;
  const items: ItineraryItem[] = [];
  const areas: Record<number, string> = {};
  let verified = 0;
  let unverified = 0;

  for (const d of (Array.isArray(raw.days) ? raw.days : []).slice(0, days.length)) {
    const day = Math.round(num(d.day, 1, maxDay, days[0]));
    if (!days.includes(day)) continue;
    const area = text(d.area, 80);
    if (area) areas[day] = area;
    for (const it of (Array.isArray(d.items) ? d.items : []).slice(0, 8)) {
      const title = text(it.title, 120);
      if (!title) continue;
      const place = await locate(trip, known, title, [text(it.searchQuery, 200), `${title}, ${trip.destination}`]);
      if (place) verified++;
      else unverified++;
      const notes = text(it.notes, 600);
      const parsed = itineraryItem(
        {
          id: uid("it"),
          day,
          time: it.time,
          title,
          location: area || trip.destination,
          ...(place ? { lat: place.lat, lng: place.lng } : {}),
          category: it.category,
          estimatedCost: Math.round(num(it.costPerPerson, 0, 1e6, 0) * trip.travelers),
          notes: place ? notes : [notes, UNVERIFIED_NOTE].filter(Boolean).join(" "),
        },
        maxDay
      );
      if (parsed) items.push(parsed);
    }
  }
  if (!items.length) throw new Error("AI: pusty plan");
  return { items: sortByTime(items), areas, verified, unverified };
}
