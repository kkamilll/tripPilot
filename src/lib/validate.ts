/**
 * Walidacja danych z zewnątrz: localStorage, importowane pliki, odpowiedzi AI, akcje asystenta.
 * Zasada: nie ufamy kształtowi danych. Typy są sprawdzane, enumy porównywane z białą listą,
 * teksty przycinane, liczby ograniczane, a niepoprawne rekordy odrzucane.
 */
import {
  ACTIVITY_CATEGORIES,
  COVER_IDS,
  EXPENSE_CATEGORIES,
  FALLBACK_RATES_TO_PLN,
  NOTE_TYPES,
  PACKING_CATEGORIES,
  STATUSES,
  TRIP_TYPES,
  WEATHER_TYPES,
} from "@/lib/catalog";
import { findPreset } from "@/lib/presets";
import { MAX_TRIP_DAYS, todayIso, uid } from "@/lib/util";
import type {
  ActivityCategory,
  BotAction,
  BotActionType,
  ChatMessage,
  CurrencyCode,
  DiaryEntry,
  Expense,
  ExpenseCategory,
  ItineraryItem,
  NoteItem,
  NoteType,
  PackingCategory,
  PackingItem,
  Trip,
  TripStatus,
  TripType,
  WeatherType,
} from "@/types/trip";

export const LIMITS = {
  short: 120,
  medium: 300,
  long: 4000,
  chat: 12000,
  url: 2048,
  trips: 1000,
  itinerary: 500,
  expenses: 1000,
  packing: 500,
  notes: 500,
  chatHistory: 100,
  diary: 500,
  photosPerEntry: 12,
  money: 1_000_000_000,
  travelers: 100,
  quantity: 999,
  importBytes: 5 * 1024 * 1024,
} as const;

// ---------- Prymitywy ----------

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

// Znaki sterujące (poza \n, \t) i niewidoczne znaki kierunku tekstu.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮⁦-⁩]/g;

export function text(v: unknown, max: number, fallback = ""): string {
  if (typeof v !== "string" && typeof v !== "number") return fallback;
  return String(v).replace(CONTROL, "").trim().slice(0, max);
}

export function num(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? parseFloat(v.replace(",", ".")) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function oneOf<T extends string>(v: unknown, allowed: Record<T, unknown>, fallback: T): T {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(allowed, v) ? (v as T) : fallback;
}

const date = (v: unknown, fallback = "") =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(new Date(v).getTime()) ? v : fallback;

const time = (v: unknown, fallback = "12:00") =>
  typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : fallback;

const iso = (v: unknown) => {
  const d = typeof v === "string" ? new Date(v) : new Date(NaN);
  return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
};

const id = (v: unknown, prefix: string) =>
  typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : uid(prefix);

const coord = (v: unknown, limit: number) =>
  typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= limit ? v : undefined;

/** Lista z limitem długości, odrzuceniem złych rekordów i unikalnymi ID. */
function list<T extends { id?: string }>(v: unknown, max: number, map: (x: unknown) => T | null): T[] {
  if (!Array.isArray(v)) return [];
  const out: T[] = [];
  const seen = new Set<string>();
  for (const raw of v) {
    if (out.length >= max) break;
    const item = map(raw);
    if (!item) continue;
    if (item.id) {
      if (seen.has(item.id)) item.id = uid("dup");
      seen.add(item.id);
    }
    out.push(item);
  }
  return out;
}

// ---------- URL ----------

const SAFE_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);

/** Zwraca URL tylko dla bezpiecznych protokołów (blokuje javascript:, data: itd.). */
export function safeUrl(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const raw = v.trim().slice(0, LIMITS.url);
  if (!raw) return undefined;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`);
    if (!SAFE_PROTOCOLS.has(url.protocol)) return undefined;
    if (url.protocol.startsWith("http") && !url.hostname.includes(".")) return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

/** Escapowanie do surowego HTML (popupy Leaflet). */
export function escapeHtml(v: unknown): string {
  const map: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "`": "&#96;" };
  return String(v ?? "").replace(/[&<>"'`]/g, (c) => map[c]);
}

export function modelName(v: unknown, fallback: string): string {
  return typeof v === "string" && /^[A-Za-z0-9._:-]{1,64}$/.test(v.trim()) ? v.trim() : fallback;
}

// ---------- Encje ----------

export function itineraryItem(v: unknown, maxDay = MAX_TRIP_DAYS): ItineraryItem | null {
  if (!isObj(v)) return null;
  const title = text(v.title, LIMITS.medium);
  if (!title) return null;
  const lat = coord(v.lat, 90);
  const lng = coord(v.lng, 180);
  return {
    id: id(v.id, "it"),
    day: Math.round(num(v.day, 1, maxDay, 1)),
    time: time(v.time),
    title,
    location: text(v.location, LIMITS.medium),
    ...(lat !== undefined && lng !== undefined ? { lat, lng } : {}),
    category: oneOf<ActivityCategory>(v.category, ACTIVITY_CATEGORIES, "other"),
    estimatedCost: num(v.estimatedCost, 0, LIMITS.money, 0),
    notes: text(v.notes, LIMITS.long),
    done: v.done === true,
    ...(v.duration !== undefined && Number.isFinite(Number(v.duration)) ? { duration: Math.round(num(v.duration, 5, 24 * 60, 60)) } : {}),
    ...(v.fixedTime === true ? { fixedTime: true } : {}),
    ...(text(v.openingHours, 200) ? { openingHours: text(v.openingHours, 200) } : {}),
  };
}

export function expense(v: unknown, fallbackCurrency: CurrencyCode): Expense | null {
  if (!isObj(v)) return null;
  const title = text(v.title, LIMITS.medium);
  if (!title) return null;
  const notes = text(v.notes, LIMITS.long);
  return {
    id: id(v.id, "exp"),
    title,
    amount: num(v.amount, 0, LIMITS.money, 0),
    currency: oneOf<CurrencyCode>(v.currency, FALLBACK_RATES_TO_PLN, fallbackCurrency),
    category: oneOf<ExpenseCategory>(v.category, EXPENSE_CATEGORIES, "other"),
    date: date(v.date, todayIso()),
    paid: v.paid === true,
    ...(notes ? { notes } : {}),
  };
}

export function packingItem(v: unknown): PackingItem | null {
  if (!isObj(v)) return null;
  const name = text(v.name, LIMITS.medium);
  if (!name) return null;
  return {
    id: id(v.id, "pack"),
    name,
    quantity: Math.round(num(v.quantity, 1, LIMITS.quantity, 1)),
    category: oneOf<PackingCategory>(v.category, PACKING_CATEGORIES, "other"),
    packed: v.packed === true,
    ...(v.essential === true ? { essential: true } : {}),
  };
}

export function note(v: unknown): NoteItem | null {
  if (!isObj(v)) return null;
  const title = text(v.title, LIMITS.medium);
  if (!title) return null;
  const referenceCode = text(v.referenceCode, LIMITS.short);
  const link = safeUrl(v.link);
  return {
    id: id(v.id, "note"),
    title,
    type: oneOf<NoteType>(v.type, NOTE_TYPES, "note"),
    content: text(v.content, LIMITS.long),
    ...(referenceCode ? { referenceCode } : {}),
    ...(link ? { link } : {}),
  };
}

const ACTION_TYPES: Record<BotActionType, true> = {
  add_itinerary: true, add_packing: true, add_expenses: true, set_budget: true, add_notes: true,
};

function action(v: unknown): BotAction | null {
  if (!isObj(v) || !oneOf(v.type, ACTION_TYPES, "" as BotActionType)) return null;
  const label = text(v.label, LIMITS.medium);
  if (!label) return null;
  // Payload jest walidowany ponownie w chwili zastosowania (actionPayload).
  return { id: id(v.id, "act"), label, type: v.type as BotActionType, payload: v.payload, ...(v.applied === true ? { applied: true } : {}) };
}

function message(v: unknown): ChatMessage | null {
  if (!isObj(v) || (v.role !== "user" && v.role !== "assistant")) return null;
  const content = text(v.content, LIMITS.chat);
  if (!content) return null;
  const actions = list(v.actions, 10, action);
  return { id: id(v.id, "msg"), role: v.role, content, timestamp: iso(v.timestamp), ...(actions.length ? { actions } : {}) };
}

/** Nazwa pliku zdjęcia nadana przez serwer (losowa, z dozwolonym rozszerzeniem). */
export const PHOTO_NAME = /^[a-f0-9]{32}\.(jpg|png|webp|gif)$/;

export function diaryEntry(v: unknown): DiaryEntry | null {
  if (!isObj(v)) return null;
  const title = text(v.title, LIMITS.medium);
  const body = text(v.text, LIMITS.long * 2);
  if (!title && !body) return null;
  const photos = Array.isArray(v.photos) ? v.photos.filter((p): p is string => typeof p === "string" && PHOTO_NAME.test(p)) : [];
  const author = text(v.author, 60);
  return {
    id: id(v.id, "diary"),
    date: date(v.date, todayIso()),
    title: title || "Wpis",
    text: body,
    rating: Math.round(num(v.rating, 1, 5, 5)),
    photos: [...new Set(photos)].slice(0, LIMITS.photosPerEntry),
    ...(author ? { author } : {}),
    createdAt: iso(v.createdAt),
  };
}

export function trip(v: unknown): Trip | null {
  if (!isObj(v)) return null;
  const destination = text(v.destination, LIMITS.short);
  const title = text(v.title, LIMITS.short) || (destination ? `Podróż: ${destination}` : "");
  if (!title) return null;

  const currency = oneOf<CurrencyCode>(v.currency, FALLBACK_RATES_TO_PLN, "PLN");
  const startDate = date(v.startDate);
  let endDate = date(v.endDate, startDate);
  if (startDate && endDate < startDate) endDate = startDate;
  const centerLat = num(v.centerLat, -90, 90, 52.2297);
  const centerLng = num(v.centerLng, -180, 180, 21.0122);
  // Starsze zapisy nie miały flagi — potwierdzamy, gdy środek zgadza się z presetem miasta.
  const preset = findPreset(destination || title);
  const locationVerified =
    v.locationVerified === true ||
    (!!preset && Math.abs(preset.lat - centerLat) < 0.05 && Math.abs(preset.lng - centerLng) < 0.05);

  return {
    id: id(v.id, "trip"),
    title,
    destination: destination || title,
    country: text(v.country, LIMITS.short) || "Świat",
    coverGradient: typeof v.coverGradient === "string" && COVER_IDS.includes(v.coverGradient) ? v.coverGradient : COVER_IDS[0],
    emoji: Array.from(text(v.emoji, 16) || "✈️").slice(0, 4).join(""),
    startDate,
    endDate,
    travelers: Math.round(num(v.travelers, 1, LIMITS.travelers, 1)),
    tripType: oneOf<TripType>(v.tripType, TRIP_TYPES, "city-break"),
    weather: oneOf<WeatherType>(v.weather, WEATHER_TYPES, "mild"),
    status: oneOf<TripStatus>(v.status, STATUSES, "planning"),
    currency,
    budgetLimit: num(v.budgetLimit, 0, LIMITS.money, 0),
    centerLat,
    centerLng,
    locationVerified,
    ...(v.autoArrange === false ? { autoArrange: false } : {}),
    ...(isObj(v.base) && text(v.base.name, LIMITS.short) && coord(v.base.lat, 90) !== undefined && coord(v.base.lng, 180) !== undefined
      ? { base: { name: text(v.base.name, LIMITS.short), lat: v.base.lat as number, lng: v.base.lng as number } }
      : {}),
    itinerary: list(v.itinerary, LIMITS.itinerary, (x) => itineraryItem(x)),
    expenses: list(v.expenses, LIMITS.expenses, (x) => expense(x, currency)),
    packing: list(v.packing, LIMITS.packing, packingItem),
    notes: list(v.notes, LIMITS.notes, note),
    chatHistory: list(v.chatHistory, Number.MAX_SAFE_INTEGER, message).slice(-LIMITS.chatHistory),
    diary: list(v.diary, LIMITS.diary, diaryEntry),
    createdAt: iso(v.createdAt),
  };
}

export const trips = (v: unknown): Trip[] => list(v, LIMITS.trips, trip);

/** Payload akcji asystenta: walidacja tuż przed zastosowaniem + świeże ID. */
export function actionPayload(a: BotAction, t: Trip) {
  const fresh = <T extends { id: string }>(x: T | null): T | null => (x ? { ...x, id: uid(x.id.split("_")[0]) } : null);
  switch (a.type) {
    case "add_itinerary":
      return { type: a.type, items: list(a.payload, 60, (x) => fresh(itineraryItem(x))) } as const;
    case "add_packing":
      return { type: a.type, items: list(a.payload, 120, (x) => fresh(packingItem(x))) } as const;
    case "add_expenses":
      return { type: a.type, items: list(a.payload, 60, (x) => fresh(expense(x, t.currency))) } as const;
    case "add_notes":
      return { type: a.type, items: list(a.payload, 60, (x) => fresh(note(x))) } as const;
    case "set_budget":
      return { type: a.type, value: num(a.payload, 0, LIMITS.money, t.budgetLimit) } as const;
  }
}
