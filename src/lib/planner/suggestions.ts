/**
 * Propozycje punktów planu bez AI (za darmo, bez tokenów), w kolejności:
 *  1) preset miasta (sprawdzone miejsca z pinezkami),
 *  2) prawdziwe miejsca w okolicy: atrakcje z Wikipedii + z OpenStreetMap, a do tego
 *     konkretne restauracje, bary i punkty widokowe z OpenStreetMap,
 *  3) ogólny szkic dnia bez pinezek.
 * Wynik jest już wpasowany w wolne godziny i nie powtarza punktów z planu.
 */
import { describeSpot, findSpots, type Spot, type SpotKind } from "@/lib/api/overpass";
import { findAttractions, type Attraction } from "@/lib/api/wikipedia";
import { convert } from "@/lib/money";
import { fitIntoSchedule, orderByProximity, pickDays } from "@/lib/planner/schedule";
import { findPreset } from "@/lib/presets";
import { distanceKm, tripDays, uid } from "@/lib/util";
import type { ActivityCategory, ItineraryItem, Trip, TripType } from "@/types/trip";

export type SuggestionSource = "preset" | "wiki" | "template";
export type WikiStatus = "ok" | "unverified" | "none" | "exhausted";

export interface Suggestions {
  items: ItineraryItem[];
  source: SuggestionSource;
  wikiStatus?: WikiStatus;
  /** Ile konkretnych lokali (restauracje, bary) z OpenStreetMap trafiło do propozycji. */
  venues?: number;
}

/** Wynik albo wartość zastępcza po przekroczeniu czasu / błędzie (zapytanie dalej grzeje cache). */
function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p.catch(() => fallback), new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}

const item = (p: Omit<ItineraryItem, "id" | "done">): ItineraryItem => ({ id: uid("it"), done: false, ...p });

function fromPreset(trip: Trip, dayList: number[], used: Set<string>): ItineraryItem[] {
  const preset = findPreset(trip.destination);
  if (!preset || !dayList.length) return [];
  const times = ["09:30", "13:00", "16:30"];
  // Po 3 punkty na dzień, kolejne dni z listy — reszta dni dostanie miejsca z Wikipedii/OSM.
  return preset.spots
    .filter((s) => !used.has(s.title.toLowerCase()))
    .slice(0, dayList.length * 3)
    .map((s, i) =>
      item({
        day: dayList[Math.floor(i / 3)],
        time: times[i % times.length],
        title: s.title,
        location: s.location,
        lat: s.lat,
        lng: s.lng,
        category: s.category,
        estimatedCost: Math.round(convert(s.estimatedCost * trip.travelers, preset.currency, trip.currency)),
        notes: s.notes,
      })
    );
}

function mapsSearch(what: string, near: { lat: number; lng: number }) {
  return `https://www.google.com/maps/search/${encodeURIComponent(what)}/@${near.lat.toFixed(5)},${near.lng.toFixed(5)},17z`;
}

/** Atrakcje z OSM, których nie ma w Wikipedii (np. popularne miejsca z wpisem w Wikidata). */
function osmSights(spots: Spot[], wiki: Attraction[]): Attraction[] {
  return spots
    .filter((s) => s.kind === "attraction" && s.score >= 6)
    .filter((s) => !wiki.some((w) => w.title.toLowerCase() === s.name.toLowerCase() || distanceKm(w, s) < 0.06))
    .map((s) => ({ title: s.name, lat: s.lat, lng: s.lng, category: "sightseeing" as const, notes: describeSpot(s) }));
}

/** Najlepiej „oceniony” lokal danego typu blisko punktu (najpierw do 1 km, potem do 2,5 km). */
function bestNear(spots: Spot[], kinds: SpotKind[], at: { lat: number; lng: number }, taken: Set<string>): Spot | null {
  const ok = spots.filter((s) => kinds.includes(s.kind) && !taken.has(s.name.toLowerCase()));
  for (const km of [1, 2.5]) {
    const near = ok.filter((s) => distanceKm(at, s) <= km);
    if (near.length) return near.reduce((a, b) => (b.score > a.score ? b : a));
  }
  return null;
}

const isChurch = (a: { title: string }) => /^(ko[sś]ci[oó][lł]|kaplica|bazylika|katedra|konkatedra|sanktuarium|klasztor|church|chapel|basilica|cathedral|chiesa|igreja|iglesia)(\s|$)/iu.test(a.title);

/** Promień i liczba atrakcji do planu: dłuższa podróż = szerszy obszar i więcej miejsc. */
export function planAttractions(trip: Trip): Promise<Attraction[]> {
  const days = tripDays(trip);
  return findAttractions(trip.centerLat, trip.centerLng, days > 3 ? 10_000 : 6000, Math.min(60, Math.max(30, days * 5 + 6)));
}

/** Dni do zaplanowania: wskazany dzień albo wszystkie dni, które mają mniej niż 3 punkty. */
export function planDays(trip: Trip, days: number, target?: number): number[] {
  if (target) return pickDays(trip.itinerary, days, target, 1);
  const count = (d: number) => trip.itinerary.filter((i) => i.day === d).length;
  const free = Array.from({ length: days }, (_, i) => i + 1).filter((d) => count(d) < 3);
  return free.length ? free.slice(0, 21) : pickDays(trip.itinerary, days, undefined, 1);
}

async function fromRealPlaces(
  trip: Trip,
  dayList: number[],
  used: Set<string>
): Promise<{ items: ItineraryItem[]; status: WikiStatus; venues: number }> {
  if (!trip.locationVerified) return { items: [], status: "unverified", venues: 0 };
  // Lokale z OSM: jedno zapytanie dla centrum (to samo co w zakładkach Odkrywaj i Mapa — zwykle już
  // w cache). Każdy krok ma limit czasu: lepszy plan bez jednej restauracji niż minuta czekania.
  const [wiki, centerSpots] = await Promise.all([
    withTimeout(planAttractions(trip), 20_000, [] as Attraction[]),
    withTimeout(findSpots(trip.centerLat, trip.centerLng, 2500), 12_000, [] as Spot[]),
  ]);
  const all = [...wiki, ...osmSights(centerSpots, wiki)];
  if (!all.length) return { items: [], status: "none", venues: 0 };
  const pool = all.filter((a) => !used.has(a.title.toLowerCase()));
  if (!pool.length) return { items: [], status: "exhausted", venues: 0 };

  const taken = new Set(used);
  const cost = (pln: number) => Math.round(convert(pln * trip.travelers, "PLN", trip.currency));
  const times = ["09:30", "11:00", "15:00", "16:30"];
  const items: ItineraryItem[] = [];
  let venues = 0;

  for (const day of dayList) {
    if (!pool.length) break;
    // Dzień wokół jednej okolicy: najbardziej znane wolne miejsce + najbliżsi sąsiedzi.
    const seed = pool.shift()!;
    // Sąsiedzi do 2,5 km, ale nie „to samo miejsce” (np. kaplica w zwiedzanym już forcie, < 150 m) —
    // takie punkty wypadają z puli, bo zobaczysz je przy okazji.
    const near: Attraction[] = [];
    const sameSpot: Attraction[] = [];
    for (const x of pool.map((a) => ({ a, km: distanceKm(seed, a) })).filter((x) => x.km <= 2.5).sort((x, y) => x.km - y.km)) {
      if ([seed, ...near].some((g) => distanceKm(g, x.a) < 0.15)) sameSpot.push(x.a);
      // Różnorodność: najwyżej jeden kościół/kaplica dziennie (Wikipedia ma ich bardzo dużo).
      else if (isChurch(x.a) && [seed, ...near].some(isChurch)) continue;
      else if (near.length < times.length - 1) near.push(x.a);
    }
    [...near, ...sameSpot].forEach((n) => pool.splice(pool.indexOf(n), 1));
    const group = orderByProximity([seed, ...near]);
    // Jedno zapytanie o lokale na całe centrum (promień 2,5 km) — kolejne zapytania dla każdego dnia
    // wydłużały plan o dziesiątki sekund. Dalsze dzielnice dostają link „restauracje w pobliżu”.
    const spots = centerSpots;
    group.forEach((a, i) => {
      taken.add(a.title.toLowerCase());
      items.push(item({ day, time: times[i], title: a.title, location: a.title, lat: a.lat, lng: a.lng, category: a.category, estimatedCost: 0, notes: a.notes }));
    });

    const last = group[group.length - 1];
    const venue = (time: string, label: string, kinds: SpotKind[], at: Attraction, pln: number, fallback: string | null) => {
      const s = bestNear(spots, kinds, at, taken);
      if (s) {
        taken.add(s.name.toLowerCase());
        if (s.kind !== "viewpoint") venues++;
        items.push(item({ day, time, title: `${label}: ${s.name}`, location: at.title, lat: s.lat, lng: s.lng, category: s.kind === "viewpoint" ? "sightseeing" : "food", estimatedCost: cost(pln), notes: describeSpot(s), ...(s.openingHours ? { openingHours: s.openingHours } : {}) }));
      } else if (fallback) {
        // Brak danych z mapy: zamiast zmyślać nazwę, link do lokali w pobliżu.
        items.push(item({ day, time, title: `${label} w okolicy: ${at.title}`, location: at.title, category: "food", estimatedCost: cost(pln), notes: `Wybierz ${fallback} z dobrymi opiniami w pobliżu: ${mapsSearch(fallback, at)}` }));
      }
    };
    venue("13:00", "Obiad", ["restaurant"], group[Math.min(1, group.length - 1)], 60, "restaurację");
    venue("18:00", "Widok", ["viewpoint"], last, 0, null);
    venue("19:30", "Kolacja", ["restaurant"], last, 110, "restaurację");
    if (trip.tripType !== "mountains") venue("21:00", "Wieczorem", ["bar"], last, 50, null);
  }
  return { items, status: "ok", venues };
}

type Tpl = [title: string, time: string, category: ActivityCategory, costPln: number, notes: string];

function templates(type: TripType, dest: string): Tpl[] {
  const t: Record<TripType, Tpl[]> = {
    "city-break": [
      [`Spacer po centrum (${dest})`, "09:30", "sightseeing", 0, "Rynek lub główny plac, kawa na start."],
      ["Lunch w lokalnej knajpie", "13:00", "food", 75, "Najlepiej z dala od głównego deptaka."],
      ["Główne muzeum lub punkt widokowy", "15:30", "sightseeing", 60, "Bilety online omijają kolejki."],
      ["Kolacja i wieczorny spacer", "19:30", "food", 110, "Lokalna kuchnia i oświetlone uliczki."],
    ],
    beach: [
      ["Plaża przed południem", "09:00", "activity", 0, "Najlepsze słońce rano. Pamiętaj o filtrze."],
      ["Obiad w nadmorskiej tawernie", "13:30", "food", 90, "Świeże ryby i owoce morza."],
      ["Kajak, SUP albo snorkeling", "16:00", "activity", 120, "Wypożyczalnie zwykle przy plaży."],
      ["Zachód słońca na promenadzie", "19:30", "sightseeing", 40, "Kolacja lub drink z widokiem."],
    ],
    mountains: [
      [`Szlak z ${dest}`, "07:30", "activity", 20, "Wcześnie = mniej ludzi i stabilniejsza pogoda."],
      ["Obiad w schronisku", "12:30", "food", 65, "Uzupełnij wodę."],
      ["Termy lub sauna", "17:00", "activity", 95, "Regeneracja po szlaku."],
      ["Kolacja w regionalnej karczmie", "19:30", "food", 85, "Lokalne specjały."],
    ],
    roadtrip: [
      [`Wyjazd z ${dest}`, "08:30", "transport", 100, "Pełny bak i mapy offline."],
      ["Punkt widokowy i kawa", "11:30", "sightseeing", 30, "Przerwa na zdjęcia."],
      ["Obiad i miasteczko po drodze", "14:00", "food", 80, "Zajrzyj na lokalny rynek."],
      ["Zameldowanie w noclegu", "18:30", "hotel", 0, "Zaplanuj trasę na jutro."],
    ],
    winter: [
      ["Narty od rana", "08:30", "activity", 160, "Najlepszy sztruks z samego rana."],
      ["Ciepły lunch na stoku", "13:00", "food", 70, "Zupa dnia i gorąca czekolada."],
      ["Basen lub sauna", "16:30", "activity", 80, "Regeneracja po nartach."],
    ],
    business: [
      ["Kawa i przegląd agendy", "08:00", "food", 35, "Sprawdź godziny spotkań."],
      ["Spotkanie / konferencja", "09:30", "other", 0, "Naładowany laptop i powerbank."],
      ["Lunch", "13:00", "food", 110, "Zachowaj fakturę do rozliczenia."],
      ["Krótki spacer po mieście", "18:30", "sightseeing", 0, "Chwila oddechu po pracy."],
    ],
  };
  return t[type];
}

export async function suggestItinerary(trip: Trip, target?: number): Promise<Suggestions> {
  const days = tripDays(trip);
  const used = new Set(trip.itinerary.map((i) => i.title.toLowerCase()));
  const fit = (items: ItineraryItem[]) => fitIntoSchedule(trip.itinerary, items, days);

  const dayList = planDays(trip, days, target);
  const preset = fromPreset(trip, dayList, used);
  const presetDays = new Set(preset.map((i) => i.day));
  const rest = dayList.filter((d) => !presetDays.has(d));
  if (preset.length && !rest.length) return { items: fit(preset), source: "preset" };

  preset.forEach((i) => used.add(i.title.toLowerCase()));
  const wiki = await fromRealPlaces(trip, rest, used);
  if (preset.length) return { items: fit([...preset, ...wiki.items]), source: "preset", venues: wiki.venues };
  if (wiki.items.length) return { items: fit(wiki.items), source: "wiki", venues: wiki.venues };

  const day = target ?? pickDays(trip.itinerary, days, undefined, 1)[0];
  const tpl = templates(trip.tripType, trip.destination).map(([title, time, category, pln, notes]) =>
    item({
      day,
      time,
      title,
      location: trip.destination,
      category,
      estimatedCost: Math.round(convert(pln * trip.travelers, "PLN", trip.currency)),
      notes,
    })
  );
  return { items: fit(tpl), source: "template", wikiStatus: wiki.status };
}
