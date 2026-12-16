/**
 * Prawdziwe miejsca z OpenStreetMap (Overpass API): lokale, atrakcje, transport publiczny
 * i przydatne punkty (apteki, bankomaty, toalety…). Darmowe, bez klucza i bez AI.
 *
 * OSM nie ma ocen, więc „jakość” lokali szacujemy z danych mapy: miejsca z wpisem w Wikipedii/Wikidata,
 * stroną www, godzinami otwarcia i opisaną kuchnią są zwykle znane i zadbane.
 * Sieciówki (tag brand) pomijamy — chodzi o lokalne miejsca. Prawdziwe oceny daje opcjonalnie
 * Google Places (lib/api/googlePlaces.ts).
 */
import { cachedCall, DAY } from "@/lib/api/cache";
import { request } from "@/lib/api/http";
import { num, safeUrl, text } from "@/lib/validate";

export type SpotKind = "restaurant" | "cafe" | "bar" | "street" | "sweet" | "viewpoint" | "attraction";

export interface Spot {
  id: string;
  name: string;
  kind: SpotKind;
  lat: number;
  lng: number;
  score: number;
  cuisine?: string;
  website?: string;
  openingHours?: string;
  address?: string;
  /** Lokal ma wpis w Wikipedii/Wikidata — zwykle kultowe miejsce. */
  famous?: boolean;
}

export const SPOT_KINDS: Record<SpotKind, { label: string; emoji: string; color: string }> = {
  restaurant: { label: "Restauracja", emoji: "🍽️", color: "#d9762f" },
  street: { label: "Street food", emoji: "🌯", color: "#c0532b" },
  cafe: { label: "Kawiarnia", emoji: "☕", color: "#8a5a3c" },
  sweet: { label: "Słodkości", emoji: "🧁", color: "#c9508a" },
  bar: { label: "Bar", emoji: "🍸", color: "#7b62c9" },
  viewpoint: { label: "Punkt widokowy", emoji: "🌅", color: "#1f9e93" },
  attraction: { label: "Atrakcja", emoji: "📸", color: "#2f7fb5" },
};

// Publiczne serwery Overpass: gdy jeden blokuje lub jest przeciążony, próbujemy kolejnego.
const ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];
let preferred = 0;

export interface OsmElement {
  type?: unknown;
  id?: unknown;
  lat?: unknown;
  lon?: unknown;
  center?: { lat?: unknown; lon?: unknown };
  tags?: Record<string, unknown>;
}

class BrokenServer extends Error {}

/** Serwery z uszkodzoną bazą (odpowiadają błyskawicznie stroną błędu) pomijamy przez 10 minut. */
const brokenUntil = new Map<number, number>();
const BROKEN_MS = 10 * 60_000;

/** Jedno zapytanie do jednego serwera; rzuca przy błędzie lub odpowiedzi, która nie jest JSON-em. */
async function ask(idx: number, query: string, signal: AbortSignal, timeoutMs: number): Promise<OsmElement[]> {
  const res = await request(
    ENDPOINTS[idx],
    { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `data=${encodeURIComponent(query)}`, signal },
    timeoutMs
  );
  if (!res.ok) throw new Error(`Overpass HTTP ${res.status}`); // 429/502/504: chwilowe przeciążenie
  const body = await res.text();
  let json: { elements?: OsmElement[]; remark?: unknown };
  try {
    json = JSON.parse(body);
  } catch {
    // Strona HTML z „runtime error: open64…” = serwer bez bazy, a nie chwilowy tłok.
    throw /open64|osm3s_osm_base|Dispatcher/i.test(body) ? new BrokenServer("Overpass: serwer uszkodzony") : new Error("Overpass: błąd serwera");
  }
  if (!Array.isArray(json.elements)) throw new Error("Overpass: błąd serwera");
  if (typeof json.remark === "string" && /runtime error|timed out/i.test(json.remark) && !json.elements.length) throw new Error("Overpass: timeout");
  return json.elements;
}

/**
 * Zapytanie do publicznych serwerów Overpass, odporne na ich częste przeciążenia:
 *  - zaczynamy od ostatnio działającego, a gdy milczy przez `hedgeMs`, pytamy równolegle kolejny,
 *  - chwilowy błąd (502/504/429) → ponowienie tego samego serwera z rosnącą przerwą,
 *  - serwer z uszkodzoną bazą jest pomijany przez 10 minut,
 *  - wygrywa pierwsza poprawna odpowiedź, resztę przerywamy; całość ma twardy limit `deadlineMs`.
 */
export async function overpass(query: string, deadlineMs = 30_000, hedgeMs = 2_500): Promise<OsmElement[]> {
  const all = new AbortController();
  const start = Date.now();
  const now = Date.now();
  let order = ENDPOINTS.map((_, k) => (preferred + k) % ENDPOINTS.length).filter((i) => (brokenUntil.get(i) ?? 0) < now);
  if (!order.length) order = ENDPOINTS.map((_, i) => i); // wszystkie „uszkodzone” — spróbuj mimo to

  return new Promise<OsmElement[]>((resolve, reject) => {
    let done = false;
    let running = 0;
    let lastError: unknown = new Error("Overpass: brak odpowiedzi");
    const attempts = new Map<number, number>();
    const timers: ReturnType<typeof setTimeout>[] = [];
    let next = 0;
    let retries = 0;
    const later = (fn: () => void, ms: number) => timers.push(setTimeout(fn, ms));
    const finish = (fn: () => void) => {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      all.abort();
      fn();
    };
    const left = () => deadlineMs - (Date.now() - start);
    const maybeGiveUp = () => {
      if (!done && running === 0 && retries === 0 && next >= order.length) finish(() => reject(lastError));
    };

    const run = (idx: number) => {
      if (done || left() < 1500) return;
      running++;
      attempts.set(idx, (attempts.get(idx) ?? 0) + 1);
      ask(idx, query, all.signal, left()).then(
        (els) => {
          preferred = idx; // ten serwer działa — zaczynamy od niego następnym razem
          finish(() => resolve(els));
        },
        (e) => {
          running--;
          if (done) return;
          lastError = e;
          if (e instanceof BrokenServer) brokenUntil.set(idx, Date.now() + BROKEN_MS);
          else if ((attempts.get(idx) ?? 0) < 4 && !(e instanceof DOMException)) {
            // Chwilowy tłok: ponów ten sam serwer po krótkiej przerwie.
            const wait = 1200 * (attempts.get(idx) ?? 1);
            if (left() > wait + 2000) {
              retries++;
              later(() => {
                retries--;
                run(idx);
                maybeGiveUp();
              }, wait);
            }
          }
          launchNext(); // nie czekaj na hedge — od razu kolejny serwer
          maybeGiveUp();
        }
      );
    };

    const launchNext = () => {
      if (done || next >= order.length) return;
      run(order[next++]);
      if (next < order.length) later(launchNext, hedgeMs);
    };

    later(() => finish(() => reject(new Error("Overpass: przekroczono czas"))), deadlineMs);
    launchNext();
  });
}

/** Tagi elementu jako czyste stringi. */
export function tagsOf(e: OsmElement): Record<string, string> {
  const t: Record<string, string> = {};
  for (const [k, v] of Object.entries(e.tags ?? {})) if (typeof v === "string") t[k] = v;
  return t;
}

export function coordsOf(e: OsmElement): { lat: number; lng: number } | null {
  const lat = num(e.lat ?? e.center?.lat, -90, 90, NaN);
  const lng = num(e.lon ?? e.center?.lon, -180, 180, NaN);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat: +lat.toFixed(6), lng: +lng.toFixed(6) } : null;
}

const KIND: Record<string, SpotKind> = {
  restaurant: "restaurant",
  fast_food: "street",
  food_court: "street",
  cafe: "cafe",
  ice_cream: "sweet",
  pastry: "sweet",
  confectionery: "sweet",
  chocolate: "sweet",
  bakery: "sweet",
  bar: "bar",
  pub: "bar",
  biergarten: "bar",
  wine_bar: "bar",
  viewpoint: "viewpoint",
  attraction: "attraction",
};

const CUISINE_PL: Record<string, string> = {
  italian: "włoska", pizza: "pizza", polish: "polska", regional: "regionalna", local: "lokalna",
  spanish: "hiszpańska", tapas: "tapas", portuguese: "portugalska", french: "francuska", japanese: "japońska",
  sushi: "sushi", ramen: "ramen", chinese: "chińska", thai: "tajska", indian: "indyjska", vietnamese: "wietnamska",
  mexican: "meksykańska", greek: "grecka", turkish: "turecka", kebab: "kebab", seafood: "owoce morza",
  fish: "ryby", steak_house: "steki", burger: "burgery", vegetarian: "wegetariańska", vegan: "wegańska",
  czech: "czeska", german: "niemiecka", mediterranean: "śródziemnomorska", coffee_shop: "kawa", cake: "ciasta",
  ice_cream: "lody", breakfast: "śniadania", bakery: "piekarnia", wine: "wino", beer: "piwo", cocktails: "koktajle",
  sandwich: "kanapki", korean: "koreańska", hungarian: "węgierska", austrian: "austriacka", georgian: "gruzińska",
  lebanese: "libańska", falafel: "falafel", donut: "pączki", pasta: "makarony", brunch: "brunch", dessert: "desery",
  crepe: "naleśniki", noodle: "makaron azjatycki", dumplings: "pierogi", gelato: "gelato", chicken: "kurczak",
};

function translateCuisine(raw: string): string | undefined {
  const list = raw.split(/[;,]/).map((c) => c.trim().toLowerCase()).filter(Boolean).slice(0, 3);
  const pl = list.map((c) => CUISINE_PL[c] ?? c.replace(/_/g, " "));
  return pl.length ? pl.join(", ") : undefined;
}

function scoreTags(t: Record<string, string>): number {
  let s = 0;
  if (t.wikidata) s += 6;
  if (t.wikipedia) s += 6;
  if (t.website || t["contact:website"]) s += 2;
  if (t.opening_hours) s += 1.5;
  if (t.cuisine) s += 1;
  if (t.phone || t["contact:phone"]) s += 0.5;
  if (t["name:en"]) s += 1; // nazwa przetłumaczona = miejsce znane turystom
  if (t.description) s += 1;
  if (t.outdoor_seating === "yes") s += 0.5;
  if (t["contact:instagram"] || t["contact:facebook"]) s += 1; // aktywne w social mediach
  return s + Math.min(3, Object.keys(t).length / 10);
}

function address(t: Record<string, string>): string | undefined {
  const street = [t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(" ");
  return street ? text(street, 120) : undefined;
}

function parseSpots(elements: OsmElement[]): Spot[] {
  const out: Spot[] = [];
  const seen = new Set<string>();
  for (const e of elements) {
    const t = tagsOf(e);
    const name = text(t["name:pl"] || t.name, 120);
    const kind = KIND[t.amenity] ?? KIND[t.tourism] ?? KIND[t.shop];
    if (!name || !kind || t.brand || t["brand:wikidata"]) continue;
    if (t.disused || t["disused:amenity"] || t.abandoned) continue;
    const c = coordsOf(e);
    if (!c) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: `${String(e.type)}/${String(e.id)}`,
      name,
      kind,
      ...c,
      score: scoreTags(t),
      cuisine: t.cuisine ? translateCuisine(t.cuisine) : undefined,
      website: safeUrl(t.website || t["contact:website"]),
      openingHours: text(t.opening_hours, 120) || undefined,
      address: address(t),
      ...(t.wikidata || t.wikipedia ? { famous: true } : {}),
    });
  }
  return out.sort((a, b) => b.score - a.score);
}

const around = (lat: number, lng: number, radius: number) => `(around:${Math.min(5000, Math.round(radius))},${lat.toFixed(5)},${lng.toFixed(5)})`;

/** Lokale i miejsca w promieniu `radius` metrów, od „najbardziej znanych”. Rzuca przy braku sieci. */
export async function findSpots(lat: number, lng: number, radius = 2500): Promise<Spot[]> {
  const key = `spots:${lat.toFixed(3)},${lng.toFixed(3)},${radius}`;
  return cachedCall(
    key,
    3 * DAY,
    async () => {
      const a = around(lat, lng, radius);
      const quality = `[~"^(website|contact:website|wikidata|opening_hours|cuisine|contact:instagram)$"~"."]`;
      const query = `[out:json][timeout:30];
(
  nwr["amenity"~"^(restaurant|cafe|ice_cream|bar|pub|biergarten|fast_food|food_court)$"]["name"]${quality}${a};
  nwr["shop"~"^(pastry|confectionery|chocolate|bakery)$"]["name"]${quality}${a};
  nwr["tourism"~"^(viewpoint|attraction)$"]["name"]${a};
);
out center tags 2500;`;
      return parseSpots(await overpass(query));
    },
    (v) => !v.length
  );
}

// ---------- Przydatne miejsca (mapa) ----------

export type UtilityKind = "pharmacy" | "atm" | "toilets" | "hospital" | "info" | "police" | "water" | "supermarket";

export const UTILITY_KINDS: Record<UtilityKind, { label: string; emoji: string; color: string }> = {
  pharmacy: { label: "Apteka", emoji: "💊", color: "#2c8549" },
  atm: { label: "Bankomat", emoji: "🏧", color: "#5468d4" },
  toilets: { label: "Toaleta", emoji: "🚻", color: "#7d8794" },
  hospital: { label: "Szpital", emoji: "🏥", color: "#bf3a2b" },
  info: { label: "Informacja turystyczna", emoji: "ℹ️", color: "#0e6b63" },
  police: { label: "Policja", emoji: "👮", color: "#1f3f73" },
  water: { label: "Woda pitna", emoji: "🚰", color: "#2f7fb5" },
  supermarket: { label: "Sklep spożywczy", emoji: "🛒", color: "#a9650c" },
};

export interface Utility {
  id: string;
  kind: UtilityKind;
  name: string;
  lat: number;
  lng: number;
  openingHours?: string;
  note?: string;
}

function utilityKind(t: Record<string, string>): UtilityKind | null {
  if (t.amenity === "pharmacy") return "pharmacy";
  if (t.amenity === "atm" || (t.amenity === "bank" && t.atm === "yes")) return "atm";
  if (t.amenity === "toilets") return "toilets";
  if (t.amenity === "hospital" && t.emergency !== "no") return "hospital";
  if (t.tourism === "information" && (t.information === "office" || t.information === "visitor_centre")) return "info";
  if (t.amenity === "police") return "police";
  if (t.amenity === "drinking_water") return "water";
  if (t.shop === "supermarket" || t.shop === "convenience") return "supermarket";
  return null;
}

/** Przydatne punkty w prostokącie mapy (south, west, north, east). */
export async function findUtilities(bbox: [number, number, number, number], kinds: UtilityKind[]): Promise<Utility[]> {
  const b = bbox.map((n) => n.toFixed(4)).join(",");
  const key = `util:${b}:${[...kinds].sort().join("|")}`;
  return cachedCall(
    key,
    7 * DAY,
    async () => {
      const parts: string[] = [];
      if (kinds.includes("pharmacy")) parts.push(`nwr["amenity"="pharmacy"](${b});`);
      if (kinds.includes("atm")) parts.push(`nwr["amenity"="atm"](${b});`, `nwr["amenity"="bank"]["atm"="yes"](${b});`);
      if (kinds.includes("toilets")) parts.push(`nwr["amenity"="toilets"](${b});`);
      if (kinds.includes("hospital")) parts.push(`nwr["amenity"="hospital"](${b});`);
      if (kinds.includes("info")) parts.push(`nwr["tourism"="information"]["information"~"^(office|visitor_centre)$"](${b});`);
      if (kinds.includes("police")) parts.push(`nwr["amenity"="police"](${b});`);
      if (kinds.includes("water")) parts.push(`node["amenity"="drinking_water"](${b});`);
      if (kinds.includes("supermarket")) parts.push(`nwr["shop"~"^(supermarket|convenience)$"](${b});`);
      if (!parts.length) return [];
      const els = await overpass(`[out:json][timeout:25];(${parts.join("")});out center tags 600;`);
      const out: Utility[] = [];
      for (const e of els) {
        const t = tagsOf(e);
        const kind = utilityKind(t);
        const c = coordsOf(e);
        if (!kind || !c) continue;
        const extra = [
          kind === "toilets" ? (t.fee === "no" ? "bezpłatna" : t.fee === "yes" ? "płatna" : "") : "",
          kind === "toilets" && t.wheelchair === "yes" ? "dla wózków" : "",
          kind === "atm" && (t.operator || t.brand) ? text(t.operator || t.brand, 60) : "",
          kind === "pharmacy" && t.dispensing === "yes" ? "realizuje recepty" : "",
        ].filter(Boolean);
        out.push({
          id: `${String(e.type)}/${String(e.id)}`,
          kind,
          name: text(t["name:pl"] || t.name || t.brand || t.operator, 120) || UTILITY_KINDS[kind].label,
          ...c,
          openingHours: text(t.opening_hours, 120) || undefined,
          note: extra.join(", ") || undefined,
        });
      }
      return out;
    },
    (v) => !v.length
  );
}

/** Link do wizytówki w Mapach Google (opinie, zdjęcia, godziny) — bez klucza API. */
export function reviewsLink(s: Pick<Spot, "name" | "lat" | "lng">): string {
  return `https://www.google.com/maps/search/${encodeURIComponent(s.name)}/@${s.lat.toFixed(5)},${s.lng.toFixed(5)},18z`;
}

export function describeSpot(s: Spot): string {
  const parts = [
    s.famous ? "Kultowe miejsce (ma wpis w Wikipedii/Wikidata)." : "",
    s.cuisine ? `Kuchnia: ${s.cuisine}.` : "",
    s.address ? `Adres: ${s.address}.` : "",
    s.openingHours ? `Godziny: ${s.openingHours}.` : "",
    `Opinie i zdjęcia: ${reviewsLink(s)}`,
    s.website ? `Strona: ${s.website}` : "",
  ];
  return parts.filter(Boolean).join(" ");
}
