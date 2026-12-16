/** Słowniki: etykiety, kolory i emoji dla wszystkich enumów modelu danych. */
import type {
  ActivityCategory,
  CurrencyCode,
  ExpenseCategory,
  NoteType,
  PackingCategory,
  TripStatus,
  TripType,
  WeatherType,
} from "@/types/trip";

interface Labeled {
  label: string;
  emoji: string;
}
interface Colored extends Labeled {
  color: string;
}

/** Kursy zapasowe (offline). Aktualne kursy NBP pobiera lib/money.ts. */
export const FALLBACK_RATES_TO_PLN: Record<CurrencyCode, number> = {
  PLN: 1, EUR: 4.25, USD: 3.7, GBP: 4.9, CZK: 0.17, CHF: 4.55, JPY: 0.024, HUF: 0.011,
  SEK: 0.38, NOK: 0.36, DKK: 0.57, TRY: 0.09, THB: 0.11, AUD: 2.4, CAD: 2.65, RON: 0.84, ISK: 0.029,
};

export const CURRENCIES = Object.keys(FALLBACK_RATES_TO_PLN) as CurrencyCode[];

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  PLN: "zł", EUR: "€", USD: "$", GBP: "£", CZK: "Kč", CHF: "CHF", JPY: "¥", HUF: "Ft",
  SEK: "kr", NOK: "kr", DKK: "kr", TRY: "₺", THB: "฿", AUD: "A$", CAD: "C$", RON: "lei", ISK: "kr",
};

export const TRIP_TYPES: Record<TripType, Labeled> = {
  "city-break": { label: "City break", emoji: "🏙️" },
  beach: { label: "Plaża i relaks", emoji: "🏖️" },
  mountains: { label: "Góry i trekking", emoji: "⛰️" },
  roadtrip: { label: "Roadtrip", emoji: "🚗" },
  winter: { label: "Zima i narty", emoji: "🎿" },
  business: { label: "Służbowo", emoji: "💼" },
};

export const WEATHER_TYPES: Record<WeatherType, Labeled> = {
  warm: { label: "Ciepło", emoji: "☀️" },
  mild: { label: "Umiarkowanie", emoji: "🌤️" },
  cold: { label: "Chłodno", emoji: "🧥" },
  rainy: { label: "Deszczowo", emoji: "🌧️" },
  snowy: { label: "Śnieg i mróz", emoji: "❄️" },
};

export const STATUSES: Record<TripStatus, { label: string; tone: "warn" | "brand" | "ok" | "muted" }> = {
  planning: { label: "Bez dat", tone: "warn" },
  upcoming: { label: "Nadchodząca", tone: "brand" },
  ongoing: { label: "W trakcie", tone: "ok" },
  completed: { label: "Zakończona", tone: "muted" },
};

export const ACTIVITY_CATEGORIES: Record<ActivityCategory, Colored> = {
  sightseeing: { label: "Zwiedzanie", emoji: "🏛️", color: "#2f7fb5" },
  food: { label: "Jedzenie", emoji: "🍽️", color: "#d9762f" },
  transport: { label: "Transport", emoji: "🚆", color: "#7b62c9" },
  hotel: { label: "Nocleg", emoji: "🏨", color: "#2f9a6e" },
  activity: { label: "Atrakcja", emoji: "🎟️", color: "#c9508a" },
  shopping: { label: "Zakupy", emoji: "🛍️", color: "#c49a1a" },
  other: { label: "Inne", emoji: "📌", color: "#7d8794" },
};

export const EXPENSE_CATEGORIES: Record<ExpenseCategory, Colored> = {
  transport: { label: "Transport i loty", emoji: "✈️", color: "#5468d4" },
  accommodation: { label: "Noclegi", emoji: "🏨", color: "#2f9a6e" },
  food: { label: "Jedzenie", emoji: "🍕", color: "#d9762f" },
  attractions: { label: "Bilety i atrakcje", emoji: "🎟️", color: "#2f7fb5" },
  shopping: { label: "Zakupy", emoji: "🛍️", color: "#c9508a" },
  insurance: { label: "Ubezpieczenie i wizy", emoji: "🛡️", color: "#c49a1a" },
  other: { label: "Inne", emoji: "💳", color: "#7d8794" },
};

export const PACKING_CATEGORIES: Record<PackingCategory, Labeled> = {
  documents: { label: "Dokumenty i pieniądze", emoji: "🛂" },
  clothes: { label: "Ubrania i buty", emoji: "👕" },
  electronics: { label: "Elektronika", emoji: "🔌" },
  toiletries: { label: "Kosmetyki", emoji: "🧴" },
  health: { label: "Apteczka", emoji: "🩹" },
  gear: { label: "Sprzęt", emoji: "🎒" },
  other: { label: "Pozostałe", emoji: "📦" },
};

export const NOTE_TYPES: Record<NoteType, Labeled> = {
  flight: { label: "Lot / transport", emoji: "✈️" },
  hotel: { label: "Nocleg", emoji: "🏨" },
  ticket: { label: "Bilet / rezerwacja", emoji: "🎟️" },
  contact: { label: "Kontakt", emoji: "📞" },
  note: { label: "Notatka", emoji: "📝" },
};

/**
 * Okładki podróży. Klucze to identyfikatory zapisane w danych (historyczne nazwy klas —
 * nie zmieniać, inaczej stare podróże stracą okładkę). Wartość to tło CSS.
 */
export const COVERS: Record<string, string> = {
  "from-sky-600 via-indigo-600 to-violet-700": "linear-gradient(135deg,#17465a 0%,#2c7a7b 100%)",
  "from-emerald-600 via-teal-600 to-cyan-700": "linear-gradient(135deg,#24513f 0%,#5f8f56 100%)",
  "from-orange-500 via-rose-500 to-pink-600": "linear-gradient(135deg,#9a3b2b 0%,#e08a5b 100%)",
  "from-amber-500 via-orange-600 to-red-600": "linear-gradient(135deg,#8f5222 0%,#d9a441 100%)",
  "from-blue-600 via-cyan-600 to-teal-500": "linear-gradient(135deg,#1f3f73 0%,#4a8fc0 100%)",
  "from-fuchsia-600 via-purple-600 to-indigo-700": "linear-gradient(135deg,#40335f 0%,#9b6487 100%)",
};
export const COVER_IDS = Object.keys(COVERS);

export function coverStyle(id: string): string {
  return COVERS[id] ?? COVERS[COVER_IDS[0]];
}

export const DAY_COLORS = ["#2f7fb5", "#2f9a6e", "#d9762f", "#c9508a", "#7b62c9", "#c49a1a", "#1f9e93", "#d0544a"];

export function dayColor(day: number): string {
  return DAY_COLORS[(Math.max(1, day) - 1) % DAY_COLORS.length];
}

export const TRIP_EMOJIS = ["✈️", "🏙️", "🏖️", "⛰️", "🚗", "🎿", "🏛️", "🌴", "🗺️", "🏕️", "🚆", "⛵"];
