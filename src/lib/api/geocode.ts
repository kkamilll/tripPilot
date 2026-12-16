/**
 * Wyszukiwanie miejsc: OpenStreetMap Nominatim (bez klucza).
 * Zasady usługi: max 1 zapytanie/s (kolejka), brak autouzupełniania przy każdym klawiszu,
 * cache wyników, widoczna atrybucja © OpenStreetMap.
 */
import { getJson, sleep } from "@/lib/api/http";
import { num, text } from "@/lib/validate";
import type { CurrencyCode } from "@/types/trip";

export interface Place {
  name: string;
  label: string;
  lat: number;
  lng: number;
  country?: string;
  countryCode?: string;
}

const ENDPOINT = "https://nominatim.openstreetmap.org";
const GAP_MS = 1100;
let queue: Promise<unknown> = Promise.resolve();
let last = 0;
const cache = new Map<string, unknown>();

function throttled<T>(task: () => Promise<T>): Promise<T> {
  const run = async () => {
    const wait = last + GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    return task();
  };
  const p = queue.then(run, run);
  queue = p.catch(() => undefined);
  return p;
}

async function cached(url: string): Promise<unknown> {
  if (cache.has(url)) return cache.get(url);
  const data = await throttled(() => getJson(url, {}, 10_000));
  cache.set(url, data);
  if (cache.size > 200) cache.delete(cache.keys().next().value as string);
  return data;
}

function toPlace(raw: unknown): Place | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const lat = num(r.lat, -90, 90, NaN);
  const lng = num(r.lon, -180, 180, NaN);
  const label = text(r.display_name, 300);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !label) return null;
  const addr = (r.address && typeof r.address === "object" ? r.address : {}) as Record<string, unknown>;
  const cc = text(addr.country_code, 2).toLowerCase();
  return {
    name: text(r.name, 120) || label.split(",")[0],
    label,
    lat: +lat.toFixed(6),
    lng: +lng.toFixed(6),
    country: text(addr.country, 120) || undefined,
    countryCode: /^[a-z]{2}$/.test(cc) ? cc : undefined,
  };
}

export async function searchPlaces(
  query: string,
  opts: { limit?: number; near?: { lat: number; lng: number } } = {}
): Promise<Place[]> {
  const q = query.trim().slice(0, 200);
  if (q.length < 2) return [];
  const params = new URLSearchParams({
    q,
    format: "jsonv2",
    addressdetails: "1",
    limit: String(opts.limit ?? 5),
    "accept-language": "pl",
  });
  if (opts.near) {
    const d = 0.35; // ~35 km: obszar preferowany, nie filtr
    const { lat, lng } = opts.near;
    params.set("viewbox", [lng - d, lat + d, lng + d, lat - d].map((n) => n.toFixed(4)).join(","));
  }
  const data = await cached(`${ENDPOINT}/search?${params}`);
  return Array.isArray(data) ? data.map(toPlace).filter((p): p is Place => !!p) : [];
}

export async function reverseGeocode(lat: number, lng: number): Promise<Place | null> {
  const params = new URLSearchParams({
    lat: lat.toFixed(5),
    lon: lng.toFixed(5),
    format: "jsonv2",
    addressdetails: "1",
    zoom: "18",
    "accept-language": "pl",
  });
  return toPlace(await cached(`${ENDPOINT}/reverse?${params}`));
}

const EURO = new Set("at be hr cy ee fi fr de gr ie it lv lt lu mt nl pt sk si es mc sm va ad me xk bg".split(" "));
const BY_COUNTRY: Record<string, CurrencyCode> = {
  pl: "PLN", us: "USD", gb: "GBP", cz: "CZK", ch: "CHF", li: "CHF", jp: "JPY", hu: "HUF", se: "SEK",
  no: "NOK", dk: "DKK", tr: "TRY", th: "THB", au: "AUD", ca: "CAD", ro: "RON", is: "ISK", ec: "USD", pa: "USD",
};

export function currencyForCountry(code?: string): CurrencyCode | undefined {
  if (!code) return undefined;
  return EURO.has(code) ? "EUR" : BY_COUNTRY[code];
}

export interface PlaceInfo {
  name: string;
  wikidata?: string;
  countryCode?: string;
  country?: string;
}

/**
 * Obszar administracyjny pod punktem (zoom: 3 = kraj, 8 = region, 10 = miasto)
 * z identyfikatorem Wikidata — pozwala znaleźć artykuły o mieście niezależnie od języka nazwy.
 */
export async function placeInfo(lat: number, lng: number, zoom: number): Promise<PlaceInfo | null> {
  const params = new URLSearchParams({
    lat: lat.toFixed(4),
    lon: lng.toFixed(4),
    format: "jsonv2",
    addressdetails: "1",
    extratags: "1",
    zoom: String(zoom),
    "accept-language": "pl",
  });
  const raw = await cached(`${ENDPOINT}/reverse?${params}`);
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const extra = (r.extratags && typeof r.extratags === "object" ? r.extratags : {}) as Record<string, unknown>;
  const addr = (r.address && typeof r.address === "object" ? r.address : {}) as Record<string, unknown>;
  const qid = text(extra.wikidata, 20);
  const cc = text(addr.country_code, 2).toLowerCase();
  const name = text(r.name, 120);
  if (!name && !cc) return null;
  return {
    name,
    ...(/^Q\d+$/.test(qid) ? { wikidata: qid } : {}),
    ...(/^[a-z]{2}$/.test(cc) ? { countryCode: cc } : {}),
    ...(text(addr.country, 120) ? { country: text(addr.country, 120) } : {}),
  };
}
