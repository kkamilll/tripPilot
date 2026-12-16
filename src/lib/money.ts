/**
 * Waluty: kursy średnie NBP (tabela A, bez klucza) z cache w localStorage,
 * w ostateczności kursy zapasowe. Przeliczenia i formatowanie kwot.
 */
import { CURRENCIES, CURRENCY_SYMBOLS, FALLBACK_RATES_TO_PLN } from "@/lib/catalog";
import type { CurrencyCode, Trip } from "@/types/trip";

export interface RatesInfo {
  source: "nbp" | "fallback";
  date?: string;
}

const CACHE_KEY = "trippilot_rates_v1";
const MAX_AGE_MS = 6 * 60 * 60 * 1000;
const NBP_URL = "https://api.nbp.pl/api/exchangerates/tables/A/?format=json";

const rates: Record<CurrencyCode, number> = { ...FALLBACK_RATES_TO_PLN };
let info: RatesInfo = { source: "fallback" };

export const ratesInfo = () => info;
const rateToPln = (c: CurrencyCode) => rates[c] ?? FALLBACK_RATES_TO_PLN[c] ?? 1;

/** Przyjmuje tylko kursy w rozsądnym zakresie (x0.25–x4 względem zapasowych). */
function apply(raw: Record<string, unknown>): number {
  let n = 0;
  for (const code of CURRENCIES) {
    if (code === "PLN") continue;
    const v = raw[code];
    const base = FALLBACK_RATES_TO_PLN[code];
    if (typeof v === "number" && Number.isFinite(v) && v > base / 4 && v < base * 4) {
      rates[code] = v;
      n++;
    }
  }
  return n;
}

const validDate = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

function readCache(): number | null {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
    if (!c || typeof c.fetchedAt !== "number" || typeof c.rates !== "object") return null;
    if (apply(c.rates) === 0) return null;
    info = { source: "nbp", date: validDate(c.date) };
    return c.fetchedAt;
  } catch {
    return null;
  }
}

/** Ładuje kursy (cache → NBP). Nigdy nie rzuca. */
export async function refreshRates(): Promise<RatesInfo> {
  if (typeof window === "undefined") return info;
  const fetchedAt = readCache();
  if (fetchedAt && Date.now() - fetchedAt < MAX_AGE_MS) return info;
  try {
    const res = await fetch(NBP_URL, {
      signal: AbortSignal.timeout(8000),
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    const table = Array.isArray(data) ? data[0] : null;
    const fresh: Record<string, number> = {};
    for (const r of Array.isArray(table?.rates) ? table.rates : []) {
      if (typeof r?.code === "string" && typeof r?.mid === "number") fresh[r.code] = r.mid;
    }
    if (apply(fresh) === 0) throw new Error("empty");
    info = { source: "nbp", date: validDate(table?.effectiveDate) };
    localStorage.setItem(CACHE_KEY, JSON.stringify({ fetchedAt: Date.now(), date: info.date, rates: fresh }));
  } catch {
    // offline — zostają kursy z cache albo zapasowe
  }
  return info;
}

export function convert(amount: number, from: CurrencyCode, to: CurrencyCode): number {
  return from === to ? amount : (amount * rateToPln(from)) / rateToPln(to);
}

const NO_DECIMALS = new Set<CurrencyCode>(["JPY", "HUF", "ISK"]);

export function formatMoney(amount: number, currency: CurrencyCode): string {
  const n = new Intl.NumberFormat("pl-PL", {
    maximumFractionDigits: NO_DECIMALS.has(currency) || Math.abs(amount) >= 1000 ? 0 : 2,
  }).format(amount);
  const sym = CURRENCY_SYMBOLS[currency];
  return currency === "USD" || currency === "GBP" ? `${sym}${n}` : `${n} ${sym}`;
}

/** Suma wydatków w walucie podróży. */
export function totalSpent(trip: Trip, onlyPaid = false): number {
  return trip.expenses
    .filter((e) => !onlyPaid || e.paid)
    .reduce((sum, e) => sum + convert(e.amount, e.currency, trip.currency), 0);
}

/** Szacowane koszty z planu dnia (w walucie podróży). */
export function plannedCosts(trip: Trip): number {
  return trip.itinerary.reduce((s, i) => s + i.estimatedCost, 0);
}
