/** Drobne, czyste funkcje: identyfikatory, daty, odmiana, geometria. */
import type { Trip, TripStatus } from "@/types/trip";

export function uid(prefix = "id"): string {
  const p = prefix.replace(/[^A-Za-z0-9-]/g, "").slice(0, 12) || "id";
  const bytes = new Uint8Array(8);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  const rand = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${p}_${rand}_${Date.now().toString(36)}`;
}

// ---------- Daty (zawsze w czasie lokalnym, bez przesunięć UTC) ----------

export const MAX_TRIP_DAYS = 30;
const DAY_MS = 86_400_000;

export function parseDate(iso: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const d = new Date(`${iso}T00:00:00`);
  return isNaN(d.getTime()) ? null : d;
}

export function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function todayIso(): string {
  return toIsoDate(new Date());
}

export function addDays(iso: string, n: number): string {
  const d = parseDate(iso) ?? new Date();
  d.setDate(d.getDate() + n);
  return toIsoDate(d);
}

/** Liczba dni wyjazdu (1–30). Bez dat: 3. */
export function tripDays(trip: Pick<Trip, "startDate" | "endDate">): number {
  const s = parseDate(trip.startDate);
  const e = parseDate(trip.endDate) ?? s;
  if (!s || !e) return 3;
  const n = Math.round((e.getTime() - s.getTime()) / DAY_MS) + 1;
  return Math.max(1, Math.min(MAX_TRIP_DAYS, n));
}

/** Ile dni do wyjazdu (ujemne = już trwa / minął). */
export function daysUntil(iso: string): number | null {
  const d = parseDate(iso);
  if (!d) return null;
  const today = parseDate(todayIso())!;
  return Math.round((d.getTime() - today.getTime()) / DAY_MS);
}

/** Status liczony z dat — zawsze aktualny, bez ręcznego przestawiania. */
export function tripStatus(trip: Pick<Trip, "startDate" | "endDate">): TripStatus {
  const start = daysUntil(trip.startDate);
  const end = daysUntil(trip.endDate || trip.startDate);
  if (start === null || end === null) return "planning";
  if (end < 0) return "completed";
  if (start <= 0) return "ongoing";
  return "upcoming";
}

/** Data konkretnego dnia wyjazdu, np. „pon, 14 gru”. */
export function dayLabel(startDate: string, day: number, long = false): string {
  const d = parseDate(startDate);
  if (!d) return `Dzień ${day}`;
  d.setDate(d.getDate() + day - 1);
  return d.toLocaleDateString("pl-PL", long
    ? { weekday: "long", day: "numeric", month: "long" }
    : { weekday: "short", day: "numeric", month: "short" });
}

/** „13–15 gru 2026”, „28 gru 2026 – 3 sty 2027”. */
export function formatRange(startDate: string, endDate: string): string {
  const s = parseDate(startDate);
  if (!s) return "Bez dat";
  const e = parseDate(endDate) ?? s;
  const mon = (d: Date) => d.toLocaleDateString("pl-PL", { month: "short" }).replace(".", "");
  const full = (d: Date) => `${d.getDate()} ${mon(d)} ${d.getFullYear()}`;
  if (e.getTime() === s.getTime()) return full(s);
  if (s.getFullYear() !== e.getFullYear()) return `${full(s)} – ${full(e)}`;
  if (s.getMonth() !== e.getMonth()) return `${s.getDate()} ${mon(s)} – ${full(e)}`;
  return `${s.getDate()}–${full(e)}`;
}

// ---------- Tekst ----------

/** Polska odmiana: plural(5, ["punkt", "punkty", "punktów"]) → „5 punktów”. */
export function plural(n: number, forms: [string, string, string]): string {
  const last = n % 10;
  const lastTwo = n % 100;
  const form =
    n === 1 ? forms[0] : last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? forms[1] : forms[2];
  return `${n} ${form}`;
}

export const points = (n: number) => plural(n, ["punkt", "punkty", "punktów"]);
export const daysWord = (n: number) => plural(n, ["dzień", "dni", "dni"]);
export const memoriesWord = (n: number) => plural(n, ["wspomnienie", "wspomnienia", "wspomnień"]);

export const timeToMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

// ---------- Geometria ----------

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

export function isAbroad(trip: Pick<Trip, "country">): boolean {
  return trip.country.trim().toLowerCase() !== "polska";
}

export const sortByTime = <T extends { day: number; time: string }>(list: T[]): T[] =>
  [...list].sort((a, b) => a.day - b.day || a.time.localeCompare(b.time));
