/**
 * Odkrywanie miejsc: viralowe lokale z sieci (AI + wyszukiwarka), linki do social mediów,
 * aktualny przewodnik po komunikacji i bezpieczeństwie oraz dodawanie miejsc do planu.
 */
import { cachedCall, DAY } from "@/lib/api/cache";
import { searchPlaces } from "@/lib/api/geocode";
import { parseJsonLoose, webSearch, type WebSource } from "@/lib/api/llm";
import { fitIntoSchedule } from "@/lib/planner/schedule";
import { arrangeDays, bestDayFor } from "@/lib/planner/smartDay";
import { distanceKm, tripDays, uid } from "@/lib/util";
import { num, text } from "@/lib/validate";
import type { ActivityCategory, AISettings, ItineraryItem, Trip } from "@/types/trip";

// ---------- Linki do social mediów i serwisów z opiniami (bez kluczy) ----------

export interface SocialLink {
  label: string;
  url: string;
}

const enc = encodeURIComponent;

/** Wyszukiwania, w których widać, co jest teraz viralowe w danym mieście. */
export function socialSearches(city: string, topic: string): SocialLink[] {
  const q = `${city} ${topic}`.trim();
  return [
    { label: "TikTok", url: `https://www.tiktok.com/search?q=${enc(q)}` },
    { label: "Instagram", url: `https://www.instagram.com/explore/search/keyword/?q=${enc(q)}` },
    { label: "YouTube Shorts", url: `https://www.youtube.com/results?search_query=${enc(`${q} #shorts`)}` },
    { label: "Mapy Google", url: `https://www.google.com/maps/search/${enc(q)}` },
    { label: "Tripadvisor", url: `https://www.tripadvisor.com/Search?q=${enc(q)}` },
    { label: "Reddit", url: `https://www.reddit.com/search/?q=${enc(q)}` },
  ];
}

/** Linki dla konkretnego miejsca: opinie, filmiki, zdjęcia. */
export function placeLinks(name: string, city: string, at?: { lat: number; lng: number }): SocialLink[] {
  return [
    { label: "Opinie", url: at ? `https://www.google.com/maps/search/${enc(name)}/@${at.lat.toFixed(5)},${at.lng.toFixed(5)},17z` : `https://www.google.com/maps/search/${enc(`${name} ${city}`)}` },
    { label: "TikTok", url: `https://www.tiktok.com/search?q=${enc(`${name} ${city}`)}` },
    { label: "Instagram", url: `https://www.instagram.com/explore/search/keyword/?q=${enc(`${name} ${city}`)}` },
  ];
}

// ---------- Viralowe miejsca z sieci (AI + wyszukiwarka) ----------

export type ViralKind = "restaurant" | "street" | "cafe" | "sweet" | "bar" | "attraction" | "viewpoint" | "experience" | "market" | "shop";

export const VIRAL_KINDS: Record<ViralKind, { label: string; emoji: string; category: ActivityCategory }> = {
  restaurant: { label: "Restauracja", emoji: "🍽️", category: "food" },
  street: { label: "Street food", emoji: "🌯", category: "food" },
  cafe: { label: "Kawiarnia", emoji: "☕", category: "food" },
  sweet: { label: "Słodkości", emoji: "🧁", category: "food" },
  bar: { label: "Bar", emoji: "🍸", category: "food" },
  attraction: { label: "Atrakcja", emoji: "📸", category: "sightseeing" },
  viewpoint: { label: "Widok", emoji: "🌅", category: "sightseeing" },
  experience: { label: "Doświadczenie", emoji: "🎟️", category: "activity" },
  market: { label: "Targ", emoji: "🧺", category: "shopping" },
  shop: { label: "Sklep", emoji: "🛍️", category: "shopping" },
};

export type ViralFocus = "all" | "food" | "sights" | "night" | "hidden";

export const VIRAL_FOCUS: Record<ViralFocus, { label: string; prompt: string; social: string }> = {
  all: { label: "Wszystko", prompt: "jedzenie, kawiarnie, desery, bary, atrakcje, punkty widokowe i doświadczenia", social: "must see" },
  food: { label: "Jedzenie", prompt: "restauracje, street food, kawiarnie, piekarnie, lody i desery, o których jest głośno", social: "food" },
  sights: { label: "Atrakcje i widoki", prompt: "atrakcje, fotogeniczne miejsca, punkty widokowe, ukryte zakątki i doświadczenia", social: "things to do" },
  night: { label: "Wieczorem", prompt: "bary koktajlowe, rooftopy, winiarnie, miejsca z muzyką na żywo, nocne targi", social: "nightlife" },
  hidden: { label: "Ukryte perełki", prompt: "mniej oczywiste miejsca polecane przez lokalnych mieszkańców (Reddit, lokalne blogi), bez tłumów", social: "hidden gems" },
};

export interface ViralPlace {
  id: string;
  name: string;
  kind: ViralKind;
  why: string;
  mustTry?: string;
  tip?: string;
  area?: string;
  rating?: number;
  reviews?: number;
  price?: string;
  /** Przybliżony koszt na osobę w EUR (bilet, posiłek) — z wyszukiwania. */
  priceEur?: number;
  platforms: string[];
  lat?: number;
  lng?: number;
}

export interface ViralResult {
  places: ViralPlace[];
  sources: WebSource[];
  summary?: string;
  at: string;
}

function viralPrompt(trip: Trip, focus: ViralFocus): string {
  const month = trip.startDate ? new Date(`${trip.startDate}T00:00:00`).toLocaleDateString("pl-PL", { month: "long", year: "numeric" }) : "najbliższy czas";
  return `Wyszukaj w internecie AKTUALNE (ostatnie 12–18 miesięcy) viralowe i najlepiej oceniane miejsca w: ${trip.destination}${trip.country && trip.country !== "Świat" ? `, ${trip.country}` : ""}.
Zakres: ${VIRAL_FOCUS[focus].prompt}.
Termin wyjazdu: ${month}. Liczba osób: ${trip.travelers}.

Szukaj w: TikTok, Instagram, YouTube, Google Maps (oceny i liczba opinii), Tripadvisor, Reddit, lokalne blogi i media.
Wybierz 12–15 miejsc, które naprawdę istnieją i działają. Pomiń zamknięte lokale i sieciówki. Mieszaj hity z mniej oczywistymi perełkami.

Odpowiedz WYŁĄCZNIE blokiem JSON (bez komentarzy) w formacie:
{"summary":"1–2 zdania po polsku o tym, co jest teraz na topie w mieście","places":[{"name":"dokładna nazwa z szyldu/Google Maps","kind":"restaurant|street|cafe|sweet|bar|attraction|viewpoint|experience|market|shop","area":"dzielnica lub ulica","why":"po polsku: dlaczego jest viralowe/polecane (1 zdanie)","mustTry":"co zamówić / co zobaczyć (krótko, po polsku) albo pusty","tip":"praktyczna rada po polsku: kolejki, rezerwacja, najlepsza pora, cena","rating":4.6,"reviews":12000,"price":"$|$$|$$$|$$$$","priceEur":18,"platforms":["TikTok","Instagram","Google"]}]}
Pola rating i reviews tylko gdy znalazłeś je w źródłach (np. Google Maps); w przeciwnym razie null.
"priceEur": typowy koszt na osobę w EUR (posiłek z napojem, bilet wstępu, drink); 0 gdy za darmo, null gdy nie wiesz.`;
}

const KINDS = Object.keys(VIRAL_KINDS) as ViralKind[];

async function geolocate(trip: Trip, places: ViralPlace[], onProgress?: (done: number, total: number) => void): Promise<ViralPlace[]> {
  const near = trip.locationVerified ? { lat: trip.centerLat, lng: trip.centerLng } : undefined;
  const out: ViralPlace[] = [];
  let i = 0;
  for (const p of places) {
    onProgress?.(++i, places.length);
    const queries = [`${p.name}, ${p.area ? `${p.area}, ` : ""}${trip.destination}`, `${p.name}, ${trip.destination}`];
    let hit: { lat: number; lng: number } | null = null;
    for (const q of queries) {
      const res = await searchPlaces(q, { limit: 3, near }).catch(() => []);
      const found = res.find((r) => !near || distanceKm(near, r) <= 40);
      if (found) {
        hit = found;
        break;
      }
    }
    out.push(hit ? { ...p, lat: hit.lat, lng: hit.lng } : p);
  }
  return out;
}

/** Viralowe miejsca z internetu. Wymaga klucza Gemini lub OpenAI. */
export async function findViral(trip: Trip, s: AISettings, focus: ViralFocus, onProgress?: (stage: string) => void): Promise<ViralResult> {
  const key = `viral2:${trip.destination.toLowerCase()}:${trip.centerLat.toFixed(2)},${trip.centerLng.toFixed(2)}:${focus}`;
  return cachedCall(
    key,
    3 * DAY,
    async () => {
      onProgress?.("Przeszukuję TikToka, Instagrama, Google i Reddita…");
      const answer = await webSearch(s, viralPrompt(trip, focus));
      const raw = parseJsonLoose<{ summary?: unknown; places?: unknown }>(answer.text);
      const list = Array.isArray(raw?.places) ? (raw!.places as Record<string, unknown>[]) : [];
      const seen = new Set<string>();
      const places: ViralPlace[] = [];
      for (const r of list.slice(0, 18)) {
        const name = text(r.name, 120);
        if (!name || seen.has(name.toLowerCase())) continue;
        seen.add(name.toLowerCase());
        const kind = KINDS.includes(r.kind as ViralKind) ? (r.kind as ViralKind) : "attraction";
        const rating = num(r.rating, 0, 5, NaN);
        const priceEur = num(r.priceEur, 0, 5000, NaN);
        const reviews = num(r.reviews, 0, 1e8, NaN);
        places.push({
          id: uid("vir"),
          name,
          kind,
          why: text(r.why, 300),
          ...(text(r.mustTry, 200) ? { mustTry: text(r.mustTry, 200) } : {}),
          ...(text(r.tip, 300) ? { tip: text(r.tip, 300) } : {}),
          ...(text(r.area, 100) ? { area: text(r.area, 100) } : {}),
          ...(Number.isFinite(rating) && rating >= 1 ? { rating: +rating.toFixed(1) } : {}),
          ...(Number.isFinite(reviews) && reviews > 0 ? { reviews: Math.round(reviews) } : {}),
          ...(/^\${1,4}$/.test(text(r.price, 4)) ? { price: text(r.price, 4) } : {}),
          ...(Number.isFinite(priceEur) ? { priceEur: Math.round(priceEur) } : {}),
          platforms: Array.isArray(r.platforms) ? r.platforms.map((x) => text(x, 20)).filter(Boolean).slice(0, 4) : [],
        });
      }
      if (!places.length) throw new Error("AI: brak miejsc w odpowiedzi");
      onProgress?.("Sprawdzam miejsca na mapie…");
      const located = await geolocate(trip, places, (d, t) => onProgress?.(`Sprawdzam miejsca na mapie (${d}/${t})…`));
      return { places: located, sources: answer.sources, summary: text(raw?.summary, 400) || undefined, at: new Date().toISOString() };
    },
    (v) => !v.places.length
  );
}

// ---------- Aktualny przewodnik z sieci (AI + wyszukiwarka) ----------

export type LiveTopic = "transport" | "safety" | "stay";

const LIVE_PROMPTS: Record<LiveTopic, (t: Trip) => string> = {
  transport: (t) => `Wyszukaj w internecie AKTUALNE informacje o komunikacji dla turysty w: ${t.destination}${t.country && t.country !== "Świat" ? `, ${t.country}` : ""}.
Odpowiedz po polsku, zwięźle, w punktach (znaki „• ”), z pogrubionymi nagłówkami w formacie **Nagłówek**:
**Aplikacje** — oficjalne aplikacje przewoźnika do biletów i rozkładów, aplikacje taxi/przejazdów, które naprawdę działają w tym mieście.
**Bilety i ceny** — rodzaje biletów, aktualne ceny, bilety turystyczne, czy działa płatność kartą zbliżeniową, czy trzeba kasować bilet.
**Z lotniska do centrum** — opcje, czas, cena.
**Zasady i mandaty** — kontrole, wysokość mandatów, rzeczy, za które turyści dostają kary.
**Pułapki** — oszustwa taksówkarzy, kieszonkowcy na konkretnych liniach.
Podawaj konkretne nazwy i liczby. Nie zmyślaj — jeśli czegoś nie znalazłeś, pomiń.`,
  safety: (t) => `Wyszukaj w internecie AKTUALNE informacje o bezpieczeństwie i lokalnych zasadach dla turysty w: ${t.destination}${t.country && t.country !== "Świat" ? `, ${t.country}` : ""}${t.startDate ? ` (wyjazd ${t.startDate})` : ""}.
Odpowiedz po polsku, zwięźle, w punktach (znaki „• ”), z pogrubionymi nagłówkami **Nagłówek**:
**Na co uważać** — aktualne oszustwa na turystów, kieszonkowcy (gdzie konkretnie), okolice, których lepiej unikać nocą.
**Przepisy i mandaty** — lokalne zakazy (alkohol, stroje, fontanny, drony, e-papierosy itd.), opłaty turystyczne, nowe przepisy.
**Zwyczaje** — napiwki, ubiór w świątyniach, savoir-vivre.
**Ważne numery i porady** — numer alarmowy, policja turystyczna, aktualne ostrzeżenia (strajki, wydarzenia w terminie wyjazdu).
Konkretnie, bez ogólników. Nie zmyślaj.`,
  stay: (t) => `Wyszukaj w internecie AKTUALNE porady, gdzie najlepiej zatrzymać się (nocleg) w: ${t.destination}${t.country && t.country !== "Świat" ? `, ${t.country}` : ""}${t.startDate ? ` w terminie ${t.startDate} – ${t.endDate}` : ""}, dla ${t.travelers} os.
Odpowiedz po polsku, zwięźle, w punktach (znaki „• ”), z pogrubionymi nagłówkami **Nagłówek**:
**Najlepsze okolice** — 3–5 dzielnic: dla kogo (pierwszy raz, życie nocne, rodziny, budżet), plusy i minusy, dojazd do centrum.
**Czego unikać** — okolice głośne, niebezpieczne nocą albo daleko od komunikacji.
**Ceny za noc** — orientacyjnie hostel / hotel 3★ / hotel 4★ w tym terminie, w lokalnej walucie i EUR. Podatek turystyczny, jeśli jest.
**Polecane miejsca** — 5–8 konkretnych, dobrze ocenianych noclegów w różnych budżetach (nazwa, dzielnica, dlaczego).
**Wskazówki** — kiedy rezerwować, na co uważać (oszustwa przy wynajmie, zasady meldunku, opłaty).
Nie zmyślaj nazw — tylko to, co znalazłeś.`,
};

export interface LiveGuide {
  text: string;
  sources: WebSource[];
  at: string;
}

export async function liveGuide(trip: Trip, s: AISettings, topic: LiveTopic): Promise<LiveGuide> {
  return cachedCall(`live:${topic}:${trip.destination.toLowerCase()}:${trip.centerLat.toFixed(2)},${trip.centerLng.toFixed(2)}`, 5 * DAY, async () => {
    const a = await webSearch(s, LIVE_PROMPTS[topic](trip));
    return { text: a.text.replace(/```[\s\S]*?```/g, "").trim(), sources: a.sources, at: new Date().toISOString() };
  });
}

// ---------- Dodawanie miejsca do planu ----------

export interface PlanCandidate {
  title: string;
  lat?: number;
  lng?: number;
  category: ActivityCategory;
  notes: string;
  location?: string;
  /** Preferowana pora: jedzenie → obiad/kolacja, bary → wieczór. */
  time?: string;
  /** Godziny otwarcia (format OSM) — do ostrzeżeń „zamknięte”. */
  openingHours?: string;
  duration?: number;
  /** Szacowany koszt dla całej grupy w walucie podróży. */
  estimatedCost?: number;
}

/** Punkt planu z miejsca; `day` = konkretny dzień lub ten, gdzie masz punkty najbliżej. Zwraca null, gdy brak miejsca w planie. */
export function planItemFrom(trip: Trip, c: PlanCandidate, day?: number): ItineraryItem | null {
  const days = tripDays(trip);
  const target = day ?? bestDayFor(trip, c.lat !== undefined && c.lng !== undefined ? { lat: c.lat, lng: c.lng } : undefined);
  const item: ItineraryItem = {
    id: uid("it"),
    day: target,
    time: c.time ?? (c.category === "food" ? "13:00" : "10:00"),
    title: c.title.slice(0, 300),
    location: (c.location ?? trip.destination).slice(0, 300),
    ...(c.lat !== undefined && c.lng !== undefined ? { lat: c.lat, lng: c.lng } : {}),
    category: c.category,
    estimatedCost: Math.max(0, Math.round(c.estimatedCost ?? 0)),
    notes: c.notes.slice(0, 4000),
    done: false,
    ...(c.openingHours ? { openingHours: c.openingHours.slice(0, 200) } : {}),
    ...(c.duration ? { duration: c.duration } : {}),
  };
  return fitIntoSchedule(trip.itinerary, [item], days)[0] ?? null;
}

/** Dodaje punkt do planu i (jeśli włączone) od razu układa jego dzień. */
export function addToPlan(trip: Trip, item: ItineraryItem): Trip {
  return arrangeDays({ ...trip, itinerary: [...trip.itinerary, item] }, [item.day]);
}

export const inPlan = (trip: Trip, title: string) => trip.itinerary.some((i) => i.title.toLowerCase() === title.toLowerCase());
