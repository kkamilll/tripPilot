/**
 * Walidacja danych z zewnątrz (przeglądarka, odpowiedzi AI, baza).
 * Zasada: nie ufamy kształtowi danych. Typy są sprawdzane, enumy porównywane z białą listą,
 * teksty przycinane, liczby ograniczane, a niepoprawne rekordy odrzucane.
 */
import { CURRENCIES, EXPENSE_CATEGORIES, INTERESTS, ITEM_KINDS, PACKING_CATEGORIES } from "@/lib/catalog";
import { tripDates, todayIso, uid } from "@/lib/util";
import type { Day, DiaryEntry, Expense, PackingItem, Pace, Place, PlanItem, Trip } from "@/types/trip";

export const LIMITS = {
  short: 120,
  medium: 300,
  long: 4000,
  diaryText: 20_000,
  trips: 500,
  itemsPerDay: 40,
  expenses: 2000,
  packing: 400,
  photosPerEntry: 40,
  money: 1_000_000_000,
  travelers: 50,
} as const;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

// Znaki sterujące (poza \n, \t) i niewidoczne znaki kierunku tekstu.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g;

export function text(v: unknown, max: number, fallback = ""): string {
  if (typeof v !== "string" && typeof v !== "number") return fallback;
  return String(v).replace(CONTROL, "").trim().slice(0, max);
}

export function num(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? parseFloat(v.replace(",", ".")) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

const oneOf = <T extends string>(v: unknown, allowed: Record<T, unknown>, fallback: T): T =>
  typeof v === "string" && Object.prototype.hasOwnProperty.call(allowed, v) ? (v as T) : fallback;

/** Data, która naprawdę istnieje w kalendarzu (JavaScript sam z siebie zamienia 31 lutego na 3 marca). */
export const isDate = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};
const date = (v: unknown, fallback: string) => (isDate(v) ? v : fallback);
const time = (v: unknown) => (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : "");
const id = (v: unknown, prefix: string) => (typeof v === "string" && /^[\w-]{1,80}$/.test(v) ? v : uid(prefix));
const money = (v: unknown) => Math.round(num(v, 0, LIMITS.money, 0) * 100) / 100;
const currency = (v: unknown, fallback = "PLN") => (typeof v === "string" && CURRENCIES.includes(v) ? v : fallback);

export const PHOTO_NAME = /^[a-f0-9]{32}\.(jpg|png|webp|gif)$/;

function place(v: unknown): Place | null {
  if (!isObj(v)) return null;
  const lat = num(v.lat, -90, 90, NaN);
  const lng = num(v.lng, -180, 180, NaN);
  const name = text(v.name, LIMITS.short);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !name) return null;
  return { name, address: text(v.address, LIMITS.medium), lat, lng };
}

function planItem(v: unknown): PlanItem | null {
  if (!isObj(v)) return null;
  const title = text(v.title, LIMITS.short);
  if (!title) return null;
  return {
    id: id(v.id, "item"),
    time: time(v.time),
    duration: Math.round(num(v.duration, 0, 24 * 60, 0)),
    title,
    kind: oneOf(v.kind, ITEM_KINDS, "other"),
    place: place(v.place),
    note: text(v.note, LIMITS.long),
    cost: money(v.cost),
    ...(v.unverified === true ? { unverified: true } : {}),
  };
}

const byTime = (a: PlanItem, b: PlanItem) => (a.time && b.time ? a.time.localeCompare(b.time) : 0);

function day(v: unknown, fallbackDate: string): Day {
  const o = isObj(v) ? v : {};
  const items = (Array.isArray(o.items) ? o.items : []).map(planItem).filter((i): i is PlanItem => !!i).slice(0, LIMITS.itemsPerDay);
  return { date: date(o.date, fallbackDate), title: text(o.title, LIMITS.short), items: items.sort(byTime) };
}

/**
 * Dni planu zawsze odpowiadają datom wyjazdu. Po zmianie dat plan zostaje przypisany
 * do tych samych dat; dni spoza nowego zakresu przepadają (formularz ostrzega przed tym).
 */
export function syncDays(days: Day[], startDate: string, endDate: string): Day[] {
  const byDate = new Map(days.map((d) => [d.date, d]));
  return tripDates(startDate, endDate).map((dt) => byDate.get(dt) ?? { date: dt, title: "", items: [] });
}

function expense(v: unknown, fallbackCurrency: string): Expense | null {
  if (!isObj(v)) return null;
  const title = text(v.title, LIMITS.short);
  const amount = money(v.amount);
  if (!title || amount <= 0) return null;
  return {
    id: id(v.id, "exp"),
    title,
    amount,
    currency: currency(v.currency, fallbackCurrency),
    category: oneOf(v.category, EXPENSE_CATEGORIES, "other"),
    date: date(v.date, todayIso()),
    paidBy: text(v.paidBy, 60),
  };
}

function packingItem(v: unknown): PackingItem | null {
  if (!isObj(v)) return null;
  const name = text(v.name, LIMITS.short);
  if (!name) return null;
  return {
    id: id(v.id, "pack"),
    name,
    qty: Math.round(num(v.qty, 1, 99, 1)),
    category: oneOf(v.category, PACKING_CATEGORIES, "other"),
    packed: v.packed === true,
  };
}

const PACES: Record<Pace, true> = { relaxed: true, normal: true, intense: true };

/** Pełna, bezpieczna podróż z niezaufanych danych albo null. */
export function trip(v: unknown): Trip | null {
  if (!isObj(v)) return null;
  const destination = text(v.destination, LIMITS.short);
  const startDate = date(v.startDate, "");
  if (!destination || !startDate) return null;
  let endDate = date(v.endDate, startDate);
  if (endDate < startDate) endDate = startDate;
  const cur = currency(v.currency);
  const lat = num(v.lat, -90, 90, NaN);
  const lng = num(v.lng, -180, 180, NaN);
  const hasPos = Number.isFinite(lat) && Number.isFinite(lng);
  const rawDays = Array.isArray(v.days) ? v.days : [];
  const days = syncDays(
    rawDays.map((d) => day(d, "")).filter((d) => d.date),
    startDate,
    endDate
  );
  const now = new Date().toISOString();
  const iso = (x: unknown) => (typeof x === "string" && !isNaN(Date.parse(x)) ? x : now);
  return {
    id: id(v.id, "trip"),
    title: text(v.title, LIMITS.short) || destination,
    destination,
    country: text(v.country, 60),
    countryCode: text(v.countryCode, 2).toLowerCase().replace(/[^a-z]/g, ""),
    lat: hasPos ? lat : null,
    lng: hasPos ? lng : null,
    startDate,
    endDate,
    travelers: Math.round(num(v.travelers, 1, LIMITS.travelers, 1)),
    currency: cur,
    pace: oneOf(v.pace, PACES, "normal"),
    interests: (Array.isArray(v.interests) ? v.interests : [])
      .filter((i): i is string => typeof i === "string" && (INTERESTS as readonly string[]).includes(i))
      .slice(0, INTERESTS.length),
    budgetLevel: Math.round(num(v.budgetLevel, 1, 3, 2)) as 1 | 2 | 3,
    budget: money(v.budget),
    notes: text(v.notes, LIMITS.long * 2),
    days,
    expenses: (Array.isArray(v.expenses) ? v.expenses : [])
      .map((e) => expense(e, cur))
      .filter((e): e is Expense => !!e)
      .slice(0, LIMITS.expenses),
    packing: (Array.isArray(v.packing) ? v.packing : [])
      .map(packingItem)
      .filter((p): p is PackingItem => !!p)
      .slice(0, LIMITS.packing),
    createdAt: iso(v.createdAt),
    updatedAt: iso(v.updatedAt),
  };
}

/** Wpis pamiętnika (bez id i dat systemowych, te nadaje serwer). */
export function diaryInput(v: unknown): Pick<DiaryEntry, "date" | "title" | "text" | "place" | "mood" | "tripId" | "photos"> | null {
  if (!isObj(v)) return null;
  const title = text(v.title, LIMITS.short);
  const body = text(v.text, LIMITS.diaryText);
  const photos = (Array.isArray(v.photos) ? v.photos : [])
    .filter((p): p is string => typeof p === "string" && PHOTO_NAME.test(p))
    .slice(0, LIMITS.photosPerEntry);
  if (!title && !body && !photos.length) return null;
  return {
    date: date(v.date, todayIso()),
    title,
    text: body,
    place: place(v.place),
    mood: Math.round(num(v.mood, 0, 5, 0)),
    tripId: typeof v.tripId === "string" && /^[\w-]{1,80}$/.test(v.tripId) ? v.tripId : null,
    photos: [...new Set(photos)],
  };
}
