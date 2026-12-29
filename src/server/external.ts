/**
 * Darmowe usługi bez klucza, wołane z serwera (przeglądarka rozmawia tylko z naszym serwerem):
 *  - Nominatim (OpenStreetMap): wyszukiwanie miejsc; limit 1 zapytanie/s, więc kolejka + cache w bazie,
 *  - Open-Meteo: prognoza pogody (do 16 dni naprzód),
 *  - NBP: średnie kursy walut (tabela A).
 */
import "server-only";
import { db } from "@/server/db";
import { FALLBACK_RATES } from "@/lib/catalog";
import { num, text } from "@/lib/validate";
import { parseDate, toIsoDate } from "@/lib/util";
import type { DayForecast } from "@/types/trip";

const UA = "TripPilot/4.0 (self-hosted trip planner)";

export async function fetchJson<T>(url: string, init: RequestInit = {}, timeoutMs = 12_000): Promise<T> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs), cache: "no-store", headers: { Accept: "application/json", "User-Agent": UA, ...init.headers } });
  if (!res.ok) throw new HttpError(res.status, await res.text().catch(() => ""));
  return (await res.json()) as T;
}

export class HttpError extends Error {
  constructor(public status: number, public body = "") {
    super(`HTTP ${status}`);
  }
}

// ---------- Nominatim ----------

export interface GeoResult {
  name: string;
  address: string;
  lat: number;
  lng: number;
  country: string;
  countryCode: string;
  kind: string;
}

let queue: Promise<unknown> = Promise.resolve();
let lastCall = 0;

/** Zapytania do Nominatim po kolei, najwyżej 1 na sekundę (zasady OpenStreetMap). */
function throttled<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const wait = lastCall + 1100 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastCall = Date.now();
    return fn();
  });
  queue = run.catch(() => {});
  return run;
}

type NominatimHit = {
  lat?: string;
  lon?: string;
  name?: string;
  display_name?: string;
  type?: string;
  addresstype?: string;
  address?: Record<string, string>;
};

function toResult(h: NominatimHit): GeoResult | null {
  const lat = num(h.lat, -90, 90, NaN);
  const lng = num(h.lon, -180, 180, NaN);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const a = h.address ?? {};
  const full = text(h.display_name, 300);
  const name = text(h.name, 120) || full.split(",")[0];
  const road = a.road || a.pedestrian || a.square || a.footway || a.street || a.place || "";
  const street = road ? [road, a.house_number].filter(Boolean).join(" ") : "";
  const city = a.city || a.town || a.village || a.municipality || a.county || "";
  return {
    name,
    address: text([street, city].filter(Boolean).join(", ") || full.split(",").slice(1, 3).join(",").trim(), 200),
    lat,
    lng,
    country: text(a.country, 60),
    countryCode: text(a.country_code, 2).toLowerCase(),
    kind: text(h.addresstype || h.type, 40),
  };
}

export interface SearchOpts {
  /** Środek obszaru, w którym szukamy (np. cel podróży). */
  near?: { lat: number; lng: number };
  /** Promień obszaru w stopniach (~111 km na stopień). */
  span?: number;
  /** Tylko wyniki z tego obszaru. */
  bounded?: boolean;
  limit?: number;
}

export async function searchPlaces(q: string, opts: SearchOpts = {}): Promise<GeoResult[]> {
  const query = text(q, 200);
  if (query.length < 2) return [];
  const params = new URLSearchParams({ q: query, format: "jsonv2", addressdetails: "1", limit: String(opts.limit ?? 6), "accept-language": "pl" });
  if (opts.near) {
    const s = opts.span ?? 0.5;
    const { lat, lng } = opts.near;
    params.set("viewbox", [lng - s, lat + s, lng + s, lat - s].map((v) => v.toFixed(4)).join(","));
    if (opts.bounded) params.set("bounded", "1");
  }
  const key = params.toString();
  const hit = db().prepare("SELECT result FROM geocache WHERE query = ?").get(key) as { result: string } | undefined;
  if (hit) return JSON.parse(hit.result) as GeoResult[];
  const raw = await throttled(() => fetchJson<NominatimHit[]>(`https://nominatim.openstreetmap.org/search?${params}`));
  const out = (Array.isArray(raw) ? raw : []).map(toResult).filter((r): r is GeoResult => !!r);
  db().prepare("INSERT OR REPLACE INTO geocache (query, result, at) VALUES (?, ?, ?)").run(key, JSON.stringify(out), Date.now());
  return out;
}

// ---------- Open-Meteo ----------

const HORIZON = 16;
const weatherCache = new Map<string, { at: number; data: DayForecast[] }>();

export async function forecast(lat: number, lng: number, from: string, to: string): Promise<DayForecast[]> {
  const s = parseDate(from);
  const e = parseDate(to) ?? s;
  if (!s || !e) return [];
  const today = parseDate(toIsoDate(new Date()))!;
  const last = new Date(today);
  last.setDate(last.getDate() + HORIZON - 1);
  const start = s < today ? today : s;
  const end = e > last ? last : e;
  if (start > end) return [];
  const params = new URLSearchParams({
    latitude: lat.toFixed(3),
    longitude: lng.toFixed(3),
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    timezone: "auto",
    start_date: toIsoDate(start),
    end_date: toIsoDate(end),
  });
  const key = params.toString();
  const hit = weatherCache.get(key);
  if (hit && Date.now() - hit.at < 3_600_000) return hit.data;
  const json = await fetchJson<{ daily?: Record<string, unknown[]> }>(`https://api.open-meteo.com/v1/forecast?${params}`);
  const d = json.daily ?? {};
  const out: DayForecast[] = [];
  (Array.isArray(d.time) ? d.time : []).forEach((date, i) => {
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const tMax = num(d.temperature_2m_max?.[i], -90, 70, NaN);
    const tMin = num(d.temperature_2m_min?.[i], -90, 70, NaN);
    if (!Number.isFinite(tMax) || !Number.isFinite(tMin)) return;
    const rain = num(d.precipitation_probability_max?.[i], 0, 100, NaN);
    out.push({ date, code: Math.round(num(d.weather_code?.[i], 0, 99, 0)), tMax: Math.round(tMax), tMin: Math.round(tMin), rain: Number.isFinite(rain) ? Math.round(rain) : null });
  });
  if (weatherCache.size > 500) weatherCache.clear();
  weatherCache.set(key, { at: Date.now(), data: out });
  return out;
}

// ---------- NBP ----------

let rates: { at: number; date: string | null; source: "nbp" | "fallback"; rates: Record<string, number> } | null = null;

/** Kursy: PLN za 1 jednostkę waluty. Odświeżane co 6 godzin; gdy NBP nie odpowiada, kursy zapasowe. */
export async function getRates() {
  if (rates && Date.now() - rates.at < 6 * 3600_000) return rates;
  try {
    const data = await fetchJson<{ effectiveDate?: string; rates?: { code?: string; mid?: number }[] }[]>("https://api.nbp.pl/api/exchangerates/tables/A/?format=json", {}, 8000);
    const table = Array.isArray(data) ? data[0] : null;
    const out: Record<string, number> = { ...FALLBACK_RATES };
    let n = 0;
    for (const r of table?.rates ?? []) {
      const base = r.code ? FALLBACK_RATES[r.code] : undefined;
      // Tylko kursy w rozsądnym zakresie względem zapasowych (ochrona przed błędnymi danymi).
      if (base && typeof r.mid === "number" && r.mid > base / 4 && r.mid < base * 4) {
        out[r.code!] = r.mid;
        n++;
      }
    }
    if (!n) throw new Error("empty");
    rates = { at: Date.now(), date: typeof table?.effectiveDate === "string" ? table.effectiveDate : null, source: "nbp", rates: out };
  } catch {
    rates = { at: Date.now() - 5.5 * 3600_000, date: null, source: "fallback", rates: { ...FALLBACK_RATES } };
  }
  return rates;
}
