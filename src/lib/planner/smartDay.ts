/**
 * Inteligentny dzień: czasy przejść między punktami, automatyczne układanie trasy i godzin,
 * ostrzeżenia (zamknięte, za ciasno, za daleko) i wybór dnia pasującego do nowego miejsca.
 *
 * Zasady układania:
 *  - punkty ze stałą godziną (rezerwacje) się nie ruszają,
 *  - posiłki zostają w swoich porach (obiad/kolacja) i dzielą dzień na odcinki,
 *  - w każdym odcinku atrakcje są ustawiane w kolejności najkrótszej trasy,
 *  - godziny liczone są od pierwszego punktu: pobyt + dojście do następnego.
 */
import { cachedCall, DAY } from "@/lib/api/cache";
import { getJson } from "@/lib/api/http";
import { distanceKm, parseDate, sortByTime, timeToMin, tripDays } from "@/lib/util";
import type { ActivityCategory, ItineraryItem, Trip } from "@/types/trip";

// ---------- Czas pobytu ----------

export const DEFAULT_DURATION: Record<ActivityCategory, number> = {
  sightseeing: 90,
  food: 75,
  activity: 120,
  shopping: 60,
  transport: 30,
  hotel: 30,
  other: 60,
};

export const durationOf = (i: Pick<ItineraryItem, "duration" | "category">) => i.duration ?? DEFAULT_DURATION[i.category];

export const fmtTime = (min: number) => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

export const fmtDuration = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`);

const round5 = (min: number) => Math.ceil(min / 5) * 5;

// ---------- Przejścia między punktami ----------

export type LegMode = "walk" | "transit";

export interface Leg {
  minutes: number;
  km: number;
  mode: LegMode;
  /** true = czas z wyznaczonej trasy pieszej (OSM), false = szacunek z odległości. */
  routed?: boolean;
}

type Pt = { lat: number; lng: number };

/** Powyżej tylu minut pieszo proponujemy komunikację. */
const WALK_MAX = 25;

/** Szacunek bez sieci: ulice nie są prostą linią (×1,3), pieszo 4,8 km/h; dalej komunikacja ~20 km/h + 10 min na dojście i czekanie. */
export function estimateLeg(a: Pt, b: Pt): Leg {
  const km = distanceKm(a, b) * 1.3;
  const walk = (km / 4.8) * 60;
  if (walk <= WALK_MAX) return { minutes: Math.max(1, Math.round(walk)), km: +km.toFixed(2), mode: "walk" };
  return { minutes: round5(10 + (km / 20) * 60), km: +km.toFixed(2), mode: "transit" };
}

/** Prawdziwe czasy przejść pieszo z serwera tras OpenStreetMap (bez klucza) dla kolejnych punktów. */
export async function routedLegs(points: Pt[]): Promise<(Leg | null)[]> {
  if (points.length < 2) return [];
  const coords = points.map((p) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(";");
  return cachedCall(`legs:${coords}`, 30 * DAY, async () => {
    const json = await getJson<{ code?: string; durations?: (number | null)[][]; distances?: (number | null)[][] }>(
      `https://routing.openstreetmap.de/routed-foot/table/v1/foot/${coords}?annotations=duration,distance`,
      {},
      12_000
    );
    if (json.code !== "Ok" || !json.distances) throw new Error("routing");
    return points.slice(1).map((b, i) => {
      const meters = json.distances?.[i]?.[i + 1];
      if (typeof meters !== "number") return null;
      const km = meters / 1000;
      // Serwer liczy ~5 km/h; czas liczymy sami z długości trasy (spójnie ze szacunkiem).
      const walk = (km / 4.8) * 60;
      if (walk <= WALK_MAX) return { minutes: Math.max(1, Math.round(walk)), km: +km.toFixed(2), mode: "walk" as const, routed: true };
      return { minutes: round5(10 + (distanceKm(points[i], b) * 1.3 / 20) * 60), km: +km.toFixed(2), mode: "transit" as const, routed: true };
    });
  });
}

export const hasPin = (i: ItineraryItem): i is ItineraryItem & Pt => i.lat !== undefined && i.lng !== undefined;

// ---------- Godziny otwarcia (podzbiór formatu OSM opening_hours) ----------

const DOW = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

/** Zakresy minut dla danego dnia tygodnia (0 = pon). null = nie umiemy odczytać. */
export function openIntervals(raw: string, dow: number): [number, number][] | null {
  const src = raw.trim();
  if (!src) return null;
  if (/^24\/7$/.test(src)) return [[0, 1440]];
  let result: [number, number][] | null = null;
  let understood = false;
  for (const rule0 of src.split(/\s*;\s*/)) {
    const rule = rule0.trim();
    if (!rule) continue;
    // Pomijamy reguły, których nie obsługujemy (święta, miesiące, tygodnie, komentarze).
    if (/PH|SH|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|week|"|sunrise|sunset|\+$/.test(rule)) continue;
    const m = rule.match(/^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?)(?:\s*,\s*(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?)*)?\s*(.*)$/);
    if (!m) continue;
    const daysPart = m[1];
    const timesPart = m[2].trim();
    let applies = true;
    if (daysPart) {
      applies = daysPart.split(/\s*,\s*/).some((d) => {
        const [a, b] = d.split("-");
        const ia = DOW.indexOf(a);
        const ib = b ? DOW.indexOf(b) : ia;
        return ia <= ib ? dow >= ia && dow <= ib : dow >= ia || dow <= ib;
      });
    }
    let intervals: [number, number][] = [];
    if (/^(off|closed)$/i.test(timesPart)) intervals = [];
    else if (!timesPart && daysPart) intervals = [[0, 1440]];
    else {
      const ranges = timesPart.split(/\s*,\s*/);
      let ok = true;
      for (const r of ranges) {
        const t = r.match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/);
        if (!t) {
          ok = false;
          break;
        }
        const s = +t[1] * 60 + +t[2];
        let e = +t[3] * 60 + +t[4];
        if (e <= s) e += 1440; // np. 18:00-02:00
        intervals.push([s, e]);
      }
      if (!ok) continue;
    }
    understood = true;
    // Późniejsza reguła nadpisuje wcześniejszą dla dni, których dotyczy (semantyka OSM).
    if (applies) result = intervals;
  }
  if (!understood) return null;
  return result ?? [];
}

export type OpenState = { state: "open" } | { state: "closed"; reason: string } | { state: "closes"; at: string } | { state: "unknown" };

/** Czy miejsce jest otwarte w czasie wizyty (start..start+min(pobyt, 45 min)). */
export function openAt(raw: string | undefined, date: Date | null, startMin: number, duration: number): OpenState {
  if (!raw || !date) return { state: "unknown" };
  const dow = (date.getDay() + 6) % 7;
  const iv = openIntervals(raw, dow);
  if (!iv) return { state: "unknown" };
  const dayName = date.toLocaleDateString("pl-PL", { weekday: "long" });
  if (!iv.length) return { state: "closed", reason: `w ${dayName === "niedziela" ? "niedzielę" : dayName === "sobota" ? "sobotę" : dayName === "środa" ? "środę" : dayName} zamknięte` };
  const need = Math.min(duration, 45);
  const hit = iv.find(([s, e]) => startMin >= s && startMin < e);
  if (!hit) {
    const nextOpen = iv.map(([s]) => s).filter((s) => s > startMin).sort((a, b) => a - b)[0];
    return { state: "closed", reason: nextOpen !== undefined ? `o tej porze zamknięte, otwierają o ${fmtTime(nextOpen)}` : `o tej porze już zamknięte` };
  }
  if (startMin + need > hit[1]) return { state: "closes", at: fmtTime(hit[1]) };
  return { state: "open" };
}

/** Godziny otwarcia punktu: pole openingHours albo „Godziny: …” w notatce (starsze punkty). */
export function hoursOf(i: Pick<ItineraryItem, "openingHours" | "notes">): string | undefined {
  if (i.openingHours) return i.openingHours;
  const m = i.notes.match(/Godziny: ([^\n]+?)\.(?:\s|$)/);
  return m?.[1];
}

export function dateOfDay(trip: Pick<Trip, "startDate">, day: number): Date | null {
  const d = parseDate(trip.startDate);
  if (!d) return null;
  d.setDate(d.getDate() + day - 1);
  return d;
}

// ---------- Analiza dnia ----------

export interface ItemInsight {
  /** Przejście z tego punktu do następnego. */
  leg?: Leg;
  end: number;
  warnings: string[];
}

export interface DayInsight {
  items: Map<string, ItemInsight>;
  endsAt?: number;
  walkKm: number;
  warnings: string[];
  /** Dojście z noclegu do pierwszego punktu i powrót z ostatniego (gdy nocleg jest ustawiony). */
  fromBase?: Leg;
  toBase?: Leg;
}

export function analyzeDay(trip: Trip, day: number, legs?: (Leg | null)[]): DayInsight {
  const items = sortByTime(trip.itinerary.filter((i) => i.day === day));
  const date = dateOfDay(trip, day);
  const out = new Map<string, ItemInsight>();
  let walkKm = 0;
  const pinnedOrder = items.filter(hasPin);
  for (let k = 0; k < items.length; k++) {
    const it = items[k];
    const start = timeToMin(it.time);
    const dur = durationOf(it);
    const end = start + dur;
    const warnings: string[] = [];
    // Przejście do następnego punktu z pinezką (punkty bez pinezki pomijamy w liczeniu trasy).
    let leg: Leg | undefined;
    const next = items[k + 1];
    if (next && hasPin(it) && hasPin(next)) {
      const idx = pinnedOrder.indexOf(it);
      const routed = legs?.[idx];
      leg = routed && pinnedOrder[idx + 1] === next ? routed : estimateLeg(it, next);
      if (leg.mode === "walk") walkKm += leg.km;
      if (leg.minutes > 45) warnings.push(`Daleko do następnego punktu (~${fmtDuration(leg.minutes)}) — może pasuje do innego dnia?`);
    }
    if (next) {
      const gap = timeToMin(next.time) - end - (leg?.minutes ?? 0);
      if (gap < -10) warnings.push(`Za ciasno: brakuje ~${fmtDuration(-gap)} do „${next.title}”${next.fixedTime ? " (stała godzina)" : ""}.`);
    }
    const open = openAt(hoursOf(it), date, start, dur);
    if (open.state === "closed") warnings.push(`Uwaga: ${open.reason}.`);
    if (open.state === "closes") warnings.push(`Zamykają o ${open.at} — przyjdź wcześniej.`);
    out.set(it.id, { leg, end, warnings });
  }
  const last = items[items.length - 1];
  const endsAt = last ? timeToMin(last.time) + durationOf(last) : undefined;
  const firstPin = pinnedOrder[0];
  const lastPin = pinnedOrder[pinnedOrder.length - 1];
  const fromBase = trip.base && firstPin ? estimateLeg(trip.base, firstPin) : undefined;
  const toBase = trip.base && lastPin ? estimateLeg(lastPin, trip.base) : undefined;
  for (const l of [fromBase, toBase]) if (l?.mode === "walk") walkKm += l.km;
  const dayWarnings: string[] = [];
  if (items.length && endsAt !== undefined && endsAt - timeToMin(items[0].time) > 13 * 60) dayWarnings.push("Bardzo długi dzień (ponad 13 h) — rozważ przeniesienie czegoś.");
  if (walkKm > 15) dayWarnings.push(`Dużo chodzenia: ~${walkKm.toFixed(1)} km pieszo.`);
  return { items: out, endsAt, walkKm, warnings: dayWarnings, fromBase, toBase };
}

// ---------- Automatyczne układanie ----------

const isMeal = (i: ItineraryItem) => i.category === "food" && timeToMin(i.time) >= 11 * 60 + 30;

/** Najkrótsza trasa (najbliższy następny) dla odcinka, zaczynając od punktu `from`. */
function routeSegment(seg: ItineraryItem[], from: Pt | null): ItineraryItem[] {
  const pinned = seg.filter(hasPin);
  const loose = seg.filter((i) => !hasPin(i));
  if (pinned.length < 2 && !from) return [...pinned, ...loose];
  const rest = [...pinned];
  const out: ItineraryItem[] = [];
  let cur: Pt | null = from;
  if (!cur) {
    cur = rest.shift()!;
    out.push(cur as ItineraryItem);
  }
  while (rest.length) {
    let best = 0;
    let bestD = Infinity;
    rest.forEach((p, k) => {
      const d = distanceKm(cur!, p);
      if (d < bestD) [best, bestD] = [k, d];
    });
    cur = rest.splice(best, 1)[0];
    out.push(cur as ItineraryItem);
  }
  return [...out, ...loose];
}

/** Na nowo układa kolejność i godziny jednego dnia (trasa od noclegu `base`, jeśli jest). */
export function arrangeDay(dayItems: ItineraryItem[], base?: Pt | null): ItineraryItem[] {
  const items = sortByTime(dayItems);
  if (items.length < 2) return items;
  // Kotwice: stała godzina albo posiłek (zostają w swoich porach); między nimi odcinki do ułożenia.
  const anchors = (i: ItineraryItem) => i.fixedTime || isMeal(i);
  const ordered: ItineraryItem[] = [];
  let seg: ItineraryItem[] = [];
  const flush = () => {
    const prev = [...ordered].reverse().find(hasPin) ?? base ?? null;
    ordered.push(...routeSegment(seg, prev));
    seg = [];
  };
  for (const it of items) {
    if (anchors(it)) {
      flush();
      ordered.push(it);
    } else seg.push(it);
  }
  flush();

  // Godziny: od pierwszego punktu, pobyt + dojście; kotwice nie wcześniej niż ich pora.
  // Punkt, który nie zdąży przed stałą godziną (rezerwacją), przechodzi na czas po niej.
  const out: ItineraryItem[] = [];
  const queue = [...ordered];
  let deferred: ItineraryItem[] = [];
  // Dzień zaczyna się o najwcześniejszej godzinie spośród punktów (nie o godzinie punktu, który po przestawieniu jest pierwszy).
  const loose = ordered.filter((i) => !i.fixedTime && !isMeal(i));
  let cursor = Math.min(...(loose.length ? loose : ordered).map((i) => timeToMin(i.time)));
  let last: ItineraryItem | null = null;
  const legTo = (from: ItineraryItem | null, to: ItineraryItem) => (!from ? 0 : hasPin(from) && hasPin(to) ? estimateLeg(from, to).minutes : 15);
  const startOf = (it: ItineraryItem) => {
    const arrive = cursor + legTo(last, it);
    if (it.fixedTime) return timeToMin(it.time);
    if (isMeal(it)) return round5(Math.max(arrive, timeToMin(it.time) >= 17 * 60 ? 18 * 60 + 30 : 12 * 60 + 30, Math.min(timeToMin(it.time), arrive + 90)));
    return round5(arrive);
  };
  const place = (it: ItineraryItem, start: number) => {
    const placed = { ...it, time: fmtTime(Math.min(start, 23 * 60 + 55)) };
    out.push(placed);
    cursor = start + durationOf(placed);
    last = placed;
  };
  while (queue.length) {
    // Luka przed stałą godziną: wstaw punkt z dalszej części dnia, który zdąży się zmieścić (najbliższy).
    if (queue[0].fixedTime) {
      const f = queue[0];
      const fits = queue
        .slice(1)
        .filter((x) => !x.fixedTime && !isMeal(x) && startOf(x) + durationOf(x) + legTo(x, f) <= timeToMin(f.time))
        .sort((x, y) => (last && hasPin(last) && hasPin(x) && hasPin(y) ? distanceKm(last as Pt, x as Pt) - distanceKm(last as Pt, y as Pt) : 0));
      if (fits.length) {
        queue.splice(queue.indexOf(fits[0]), 1);
        queue.unshift(fits[0]);
      }
    }
    const it = queue.shift()!;
    const start = startOf(it);
    if (!it.fixedTime) {
      const nextFixed = queue.find((x) => x.fixedTime);
      if (nextFixed && start + durationOf(it) + legTo(it, nextFixed) > timeToMin(nextFixed.time) + 10) {
        deferred.push(it);
        continue;
      }
    }
    place(it, start);
    if (it.fixedTime && deferred.length) {
      queue.unshift(...routeSegment(deferred, hasPin(it) ? it : null));
      deferred = [];
    }
  }
  for (const it of routeSegment(deferred, last)) place(it, startOf(it));
  return out;
}

/** Przestawia wskazane dni podróży (jeśli automatyczne układanie jest włączone albo `force`). */
export function arrangeDays(trip: Trip, days: Iterable<number>, force = false): Trip {
  if (!force && trip.autoArrange === false) return trip;
  const set = new Set(days);
  if (!set.size) return trip;
  const untouched = trip.itinerary.filter((i) => !set.has(i.day));
  const arranged = [...set].flatMap((d) => arrangeDay(trip.itinerary.filter((i) => i.day === d), trip.base));
  return { ...trip, itinerary: [...untouched, ...arranged] };
}

/** Dzień, do którego miejsce najlepiej pasuje: najbliżej innych punktów, nie przepełniony. */
export function bestDayFor(trip: Trip, at?: Pt): number {
  const days = tripDays(trip);
  const count = (d: number) => trip.itinerary.filter((i) => i.day === d).length;
  const loosest = Array.from({ length: days }, (_, i) => i + 1).sort((a, b) => count(a) - count(b) || a - b)[0];
  if (!at) return loosest;
  let best = loosest;
  let bestKm = Infinity;
  for (let d = 1; d <= days; d++) {
    if (count(d) >= 7) continue;
    for (const i of trip.itinerary) {
      if (i.day !== d || !hasPin(i)) continue;
      const km = distanceKm(at, i);
      if (km < bestKm) [best, bestKm] = [d, km];
    }
  }
  return bestKm <= 1.5 ? best : loosest;
}

// ---------- Cała podróż według okolic ----------

const centroid = (pts: Pt[]): Pt => ({ lat: pts.reduce((a, p) => a + p.lat, 0) / pts.length, lng: pts.reduce((a, p) => a + p.lng, 0) / pts.length });

/** Podział punktów na `k` okolic (k-means z deterministycznym startem i limitem wielkości grupy). */
function clusters<T extends Pt>(pts: T[], k: number): T[][] {
  if (k <= 1 || pts.length <= 1) return [pts];
  // Start: najdalej od siebie położone punkty (k-means++ bez losowości).
  const centers: Pt[] = [centroid(pts)];
  centers[0] = pts.reduce((a, p) => (distanceKm(p, centers[0]) > distanceKm(a, centers[0]) ? p : a), pts[0]);
  while (centers.length < k) centers.push(pts.reduce((a, p) => (Math.min(...centers.map((c) => distanceKm(p, c))) > Math.min(...centers.map((c) => distanceKm(a, c))) ? p : a), pts[0]));
  const cap = Math.ceil(pts.length / k) + 1;
  let groups: T[][] = [];
  for (let iter = 0; iter < 12; iter++) {
    groups = centers.map(() => []);
    // Najpierw punkty „pewne” (duża różnica między najbliższym a drugim centrum), potem reszta.
    const order = [...pts].sort((a, b) => {
      const da = centers.map((c) => distanceKm(a, c)).sort((x, y) => x - y);
      const db = centers.map((c) => distanceKm(b, c)).sort((x, y) => x - y);
      return (db[1] ?? 0) - db[0] - ((da[1] ?? 0) - da[0]);
    });
    for (const p of order) {
      const ranked = centers.map((c, i) => ({ i, d: distanceKm(p, c) })).sort((x, y) => x.d - y.d);
      const pick = ranked.find((r) => groups[r.i].length < cap) ?? ranked[0];
      groups[pick.i].push(p);
    }
    const moved = groups.map((g, i) => (g.length ? centroid(g) : centers[i]));
    const shift = moved.reduce((a, c, i) => a + distanceKm(c, centers[i]), 0);
    moved.forEach((c, i) => (centers[i] = c));
    if (shift < 0.01) break;
  }
  return groups;
}

/**
 * Układa całą podróż: atrakcje blisko siebie trafiają na ten sam dzień, lokale do dnia
 * z najbliższymi atrakcjami (max 3 posiłki/wyjścia dziennie), potem trasa i godziny w każdym dniu.
 * Punkty ze stałą godziną i bez pinezki zostają w swoich dniach.
 */
export function arrangeTrip(trip: Trip): Trip {
  const days = tripDays(trip);
  const movable = trip.itinerary.filter((i) => hasPin(i) && !i.fixedTime && !i.done);
  const stay = trip.itinerary.filter((i) => !movable.includes(i));
  const sights = movable.filter((i) => i.category !== "food") as (ItineraryItem & Pt)[];
  const food = movable.filter((i) => i.category === "food") as (ItineraryItem & Pt)[];
  if (days < 2 || movable.length < 2) return arrangeDays(trip, Array.from({ length: days }, (_, i) => i + 1), true);

  const groups = clusters(sights.length ? sights : food, Math.min(days, Math.max(1, (sights.length ? sights : food).length))).filter((g) => g.length);
  // Każda okolica → dzień, w którym już jest najwięcej jej punktów (mniej przeskoków dla użytkownika).
  const freeDays = new Set(Array.from({ length: days }, (_, i) => i + 1));
  const dayOf = new Map<ItineraryItem, number>();
  const groupDay: number[] = [];
  [...groups.keys()].sort((a, b) => groups[b].length - groups[a].length).forEach((gi) => {
    const c = centroid(groups[gi]);
    // Głosy: punkty grupy już w tym dniu + stałe punkty dnia (rezerwacje) blisko tej okolicy przyciągają ją, daleko — odpychają.
    const vote = (d: number) =>
      groups[gi].filter((i) => i.day === d).length +
      stay.filter((s) => s.day === d && hasPin(s)).reduce((a, s) => a + (distanceKm(c, s as Pt) < 1.5 ? 4 : -2), 0) -
      stay.filter((s) => s.day === d && !hasPin(s)).length * 0.1;
    const votes = [...freeDays].map((d) => ({ d, n: vote(d) })).sort((x, y) => y.n - x.n || x.d - y.d);
    const d = votes[0].d;
    freeDays.delete(d);
    groupDay[gi] = d;
    groups[gi].forEach((i) => dayOf.set(i, d));
  });

  // Lokale: do dnia z najbliższą atrakcją, maksymalnie 3 „wyjścia na jedzenie” dziennie.
  if (sights.length) {
    const meals = new Map<number, number>();
    stay.filter((i) => i.category === "food").forEach((i) => meals.set(i.day, (meals.get(i.day) ?? 0) + 1));
    for (const f of food) {
      const ranked = sights.map((s) => ({ d: dayOf.get(s)!, km: distanceKm(f, s) })).sort((a, b) => a.km - b.km);
      const pick = ranked.find((r) => (meals.get(r.d) ?? 0) < 3) ?? ranked[0];
      dayOf.set(f, pick.d);
      meals.set(pick.d, (meals.get(pick.d) ?? 0) + 1);
    }
  }
  const moved = movable.map((i) => ({ ...i, day: dayOf.get(i) ?? i.day }));
  return arrangeDays({ ...trip, itinerary: [...stay, ...moved] }, Array.from({ length: days }, (_, i) => i + 1), true);
}
