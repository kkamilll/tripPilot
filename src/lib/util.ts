/** Drobne, czyste funkcje: identyfikatory, daty, odmiana, geometria. */

export function uid(prefix = "id"): string {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  return `${prefix}_${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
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

export const todayIso = () => toIsoDate(new Date());

export function addDays(iso: string, n: number): string {
  const d = parseDate(iso) ?? new Date();
  d.setDate(d.getDate() + n);
  return toIsoDate(d);
}

/** Kolejne daty wyjazdu (najwyżej 30). */
export function tripDates(startDate: string, endDate: string): string[] {
  const s = parseDate(startDate);
  const e = parseDate(endDate) ?? s;
  if (!s || !e || e < s) return s ? [startDate] : [];
  const n = Math.min(MAX_TRIP_DAYS, Math.round((e.getTime() - s.getTime()) / DAY_MS) + 1);
  return Array.from({ length: n }, (_, i) => addDays(startDate, i));
}

/** Ile dni do daty (ujemne = minęła). */
export function daysUntil(iso: string): number | null {
  const d = parseDate(iso);
  if (!d) return null;
  return Math.round((d.getTime() - parseDate(todayIso())!.getTime()) / DAY_MS);
}

export type TripStatus = "upcoming" | "ongoing" | "completed";

export function tripStatus(t: { startDate: string; endDate: string }): TripStatus {
  const start = daysUntil(t.startDate) ?? 1;
  const end = daysUntil(t.endDate || t.startDate) ?? 1;
  if (end < 0) return "completed";
  if (start <= 0) return "ongoing";
  return "upcoming";
}

const MONTH = (d: Date) => d.toLocaleDateString("pl-PL", { month: "short" }).replace(".", "");

/** „13-15 gru 2026”, „28 gru 2026 - 3 sty 2027”. */
export function formatRange(startDate: string, endDate: string): string {
  const s = parseDate(startDate);
  if (!s) return "Bez dat";
  const e = parseDate(endDate) ?? s;
  const full = (d: Date) => `${d.getDate()} ${MONTH(d)} ${d.getFullYear()}`;
  if (e.getTime() === s.getTime()) return full(s);
  if (s.getFullYear() !== e.getFullYear()) return `${full(s)} - ${full(e)}`;
  if (s.getMonth() !== e.getMonth()) return `${s.getDate()} ${MONTH(s)} - ${full(e)}`;
  return `${s.getDate()}-${full(e)}`;
}

/** „pon, 14 gru” albo „poniedziałek, 14 grudnia”. */
export function formatDay(iso: string, long = false): string {
  const d = parseDate(iso);
  if (!d) return iso;
  return d.toLocaleDateString(
    "pl-PL",
    long ? { weekday: "long", day: "numeric", month: "long", year: "numeric" } : { weekday: "short", day: "numeric", month: "short" }
  );
}

export const weekdayName = (iso: string) => parseDate(iso)?.toLocaleDateString("pl-PL", { weekday: "long" }) ?? "";

export function timeToMin(t: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export const minToTime = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

export function formatDuration(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

// ---------- Tekst ----------

/** Polska odmiana: plural(5, ["dzień", "dni", "dni"]) → „5 dni”. */
export function plural(n: number, forms: [string, string, string]): string {
  const last = n % 10;
  const lastTwo = n % 100;
  const form = n === 1 ? forms[0] : last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? forms[1] : forms[2];
  return `${n} ${form}`;
}

export const daysWord = (n: number) => plural(n, ["dzień", "dni", "dni"]);

// ---------- Geometria ----------

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

