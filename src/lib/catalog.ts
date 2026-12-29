/** Słowniki: waluty, kategorie, zainteresowania. */
import type { ExpenseCategory, ItemKind, PackingCategory, Pace } from "@/types/trip";

/** Kursy zapasowe (PLN za 1 jednostkę), gdy NBP jest niedostępny. */
export const FALLBACK_RATES: Record<string, number> = {
  PLN: 1, EUR: 4.25, USD: 3.7, GBP: 4.9, CZK: 0.17, CHF: 4.55, JPY: 0.024, HUF: 0.011, SEK: 0.38, NOK: 0.36,
  DKK: 0.57, TRY: 0.09, THB: 0.11, AUD: 2.4, CAD: 2.65, RON: 0.84, ISK: 0.029, HRK: 0.56, BGN: 2.17, MXN: 0.2,
  CNY: 0.51, KRW: 0.0027, INR: 0.044, ILS: 1.0, ZAR: 0.2, NZD: 2.2, SGD: 2.8, HKD: 0.47, BRL: 0.68, UAH: 0.09,
};

export const CURRENCIES = Object.keys(FALLBACK_RATES);

const SYMBOLS: Record<string, string> = { PLN: "zł", EUR: "€", USD: "$", GBP: "£", CZK: "Kč", CHF: "CHF", JPY: "¥", HUF: "Ft", TRY: "₺", THB: "฿" };
export const currencySymbol = (c: string) => SYMBOLS[c] ?? c;

/** Waluta kraju (kod ISO kraju z OpenStreetMap). */
const COUNTRY_CURRENCY: Record<string, string> = {
  pl: "PLN", gb: "GBP", us: "USD", cz: "CZK", ch: "CHF", li: "CHF", jp: "JPY", hu: "HUF", se: "SEK", no: "NOK", dk: "DKK",
  tr: "TRY", th: "THB", au: "AUD", ca: "CAD", ro: "RON", is: "ISK", bg: "BGN", mx: "MXN", cn: "CNY", kr: "KRW", in: "INR",
  il: "ILS", za: "ZAR", nz: "NZD", sg: "SGD", hk: "HKD", br: "BRL", ua: "UAH",
};
const EURO = new Set("at be cy de ee es fi fr gr hr ie it lt lu lv mt nl pt si sk me xk ad mc sm va".split(" "));

export function currencyForCountry(code: string): string {
  const c = code.toLowerCase();
  return EURO.has(c) ? "EUR" : COUNTRY_CURRENCY[c] ?? "EUR";
}

export const ITEM_KINDS: Record<ItemKind, { label: string; emoji: string; color: string }> = {
  sight: { label: "Zwiedzanie", emoji: "🏛️", color: "#0e6b63" },
  food: { label: "Jedzenie", emoji: "🍽️", color: "#c25230" },
  drink: { label: "Kawa / bar", emoji: "☕", color: "#9a5b13" },
  activity: { label: "Aktywność", emoji: "🎟️", color: "#6b4fc2" },
  transport: { label: "Przejazd", emoji: "🚆", color: "#3d6fb6" },
  other: { label: "Inne", emoji: "📍", color: "#6e695f" },
};

export const PACES: Record<Pace, { label: string; hint: string }> = {
  relaxed: { label: "Spokojnie", hint: "3–4 punkty dziennie, dużo przerw" },
  normal: { label: "Normalnie", hint: "5–6 punktów dziennie" },
  intense: { label: "Intensywnie", hint: "7–8 punktów, od rana do wieczora" },
};

export const INTERESTS = [
  "zabytki", "muzea", "sztuka", "jedzenie", "kawiarnie", "nocne życie", "zakupy", "natura",
  "widoki", "plaża", "góry", "architektura", "historia", "z dziećmi", "lokalne klimaty",
] as const;

export const BUDGET_LEVELS: Record<1 | 2 | 3, string> = { 1: "Oszczędnie", 2: "Średnio", 3: "Komfortowo" };

export const EXPENSE_CATEGORIES: Record<ExpenseCategory, { label: string; emoji: string }> = {
  transport: { label: "Transport", emoji: "✈️" },
  stay: { label: "Nocleg", emoji: "🛏️" },
  food: { label: "Jedzenie", emoji: "🍝" },
  tickets: { label: "Bilety i atrakcje", emoji: "🎟️" },
  shopping: { label: "Zakupy", emoji: "🛍️" },
  other: { label: "Inne", emoji: "💳" },
};

export const PACKING_CATEGORIES: Record<PackingCategory, string> = {
  documents: "Dokumenty i pieniądze",
  clothes: "Ubrania",
  toiletries: "Kosmetyki",
  electronics: "Elektronika",
  health: "Zdrowie",
  gear: "Sprzęt",
  other: "Inne",
};

/** Kolory kolejnych dni (mapa, plakat, film). */
export const DAY_COLORS = ["#0e6b63", "#c25230", "#3d6fb6", "#9a5b13", "#6b4fc2", "#2c8549", "#bf3a6b", "#4b6b7a"];
export const dayColor = (i: number) => (i < 0 ? "#6e695f" : DAY_COLORS[i % DAY_COLORS.length]);

export const MOODS = ["", "😞", "😕", "🙂", "😊", "🤩"];

/** Kolor okładki podróży wyliczony z jej id (stały dla danej podróży). */
export function coverHue(id: string): number {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 360;
}

export const coverStyle = (id: string) => {
  const hue = coverHue(id);
  return { backgroundImage: `linear-gradient(135deg, hsl(${hue} 55% 42%), hsl(${(hue + 40) % 360} 60% 30%))` };
};
