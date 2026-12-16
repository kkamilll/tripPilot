/** Prognoza Open-Meteo (bez klucza). Sięga ~16 dni naprzód. */
import { getJson } from "@/lib/api/http";
import { parseDate, toIsoDate } from "@/lib/util";
import { num } from "@/lib/validate";

export interface DayForecast {
  date: string;
  code: number;
  tMax: number;
  tMin: number;
  rain: number | null;
}

const HORIZON = 16;
const cache = new Map<string, { at: number; data: DayForecast[] }>();

/** Część wyjazdu, która mieści się w oknie prognozy. */
export function forecastWindow(startDate: string, endDate: string) {
  const s = parseDate(startDate);
  const e = parseDate(endDate) ?? s;
  if (!s || !e) return null;
  const today = parseDate(toIsoDate(new Date()))!;
  const last = new Date(today);
  last.setDate(last.getDate() + HORIZON - 1);
  const from = s < today ? today : s;
  const to = e > last ? last : e;
  return from > to ? null : { from: toIsoDate(from), to: toIsoDate(to) };
}

export async function getForecast(lat: number, lng: number, startDate: string, endDate: string): Promise<DayForecast[]> {
  const win = forecastWindow(startDate, endDate);
  if (!win) return [];
  const params = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lng.toFixed(4),
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    timezone: "auto",
    start_date: win.from,
    end_date: win.to,
  });
  const url = `https://api.open-meteo.com/v1/forecast?${params}`;
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < 3_600_000) return hit.data;

  const json = await getJson<{ daily?: Record<string, unknown[]> }>(url, {}, 10_000);
  const d = json.daily ?? {};
  const out: DayForecast[] = [];
  (Array.isArray(d.time) ? d.time : []).slice(0, HORIZON).forEach((date, i) => {
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const tMax = num(d.temperature_2m_max?.[i], -90, 70, NaN);
    const tMin = num(d.temperature_2m_min?.[i], -90, 70, NaN);
    if (!Number.isFinite(tMax) || !Number.isFinite(tMin)) return;
    const rain = num(d.precipitation_probability_max?.[i], 0, 100, NaN);
    out.push({
      date,
      code: Math.round(num(d.weather_code?.[i], 0, 99, 0)),
      tMax: Math.round(tMax),
      tMin: Math.round(tMin),
      rain: Number.isFinite(rain) ? Math.round(rain) : null,
    });
  });
  cache.set(url, { at: Date.now(), data: out });
  return out;
}

/** Kod WMO → emoji + opis. */
export function describeWeather(code: number): { emoji: string; label: string } {
  if (code === 0) return { emoji: "☀️", label: "Bezchmurnie" };
  if (code <= 2) return { emoji: "🌤️", label: "Częściowe zachmurzenie" };
  if (code === 3) return { emoji: "☁️", label: "Pochmurno" };
  if (code <= 48) return { emoji: "🌫️", label: "Mgła" };
  if (code <= 57) return { emoji: "🌦️", label: "Mżawka" };
  if (code <= 67) return { emoji: "🌧️", label: "Deszcz" };
  if (code <= 77) return { emoji: "❄️", label: "Śnieg" };
  if (code <= 82) return { emoji: "🌧️", label: "Przelotne opady" };
  if (code <= 86) return { emoji: "🌨️", label: "Przelotny śnieg" };
  return { emoji: "⛈️", label: "Burza" };
}

export function weatherHint(days: DayForecast[]): string | null {
  if (!days.length) return null;
  const max = Math.max(...days.map((d) => d.tMax));
  const min = Math.min(...days.map((d) => d.tMin));
  const rainy = days.filter((d) => (d.rain ?? 0) >= 50 || (d.code >= 51 && d.code <= 82)).length;
  const hints: string[] = [];
  if (rainy) hints.push(`deszcz możliwy w ${rainy} ${rainy === 1 ? "dzień" : "dni"}: weź kurtkę lub parasol`);
  if (min <= 2) hints.push("przymrozki: czapka i rękawiczki");
  else if (min <= 10) hints.push("chłodne wieczory: ciepła warstwa");
  if (max >= 28) hints.push("upał: krem z filtrem i woda");
  return hints.length ? hints.join(" · ") : "pogoda bez niespodzianek";
}
