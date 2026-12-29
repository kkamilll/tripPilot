/** Przeliczanie i formatowanie kwot. Kursy (PLN za 1 jednostkę) przychodzą z /api/rates (NBP). */
import { currencySymbol, FALLBACK_RATES } from "@/lib/catalog";
import type { Trip } from "@/types/trip";

export type Rates = Record<string, number>;

export function convert(amount: number, from: string, to: string, rates: Rates): number {
  if (from === to) return amount;
  const r = (c: string) => rates[c] ?? FALLBACK_RATES[c] ?? 1;
  return (amount * r(from)) / r(to);
}

const NO_DECIMALS = new Set(["JPY", "HUF", "ISK", "KRW"]);

export function formatMoney(amount: number, currency: string): string {
  const n = new Intl.NumberFormat("pl-PL", {
    maximumFractionDigits: NO_DECIMALS.has(currency) || Math.abs(amount) >= 1000 ? 0 : 2,
  }).format(amount);
  const sym = currencySymbol(currency);
  return currency === "USD" || currency === "GBP" ? `${sym}${n}` : `${n} ${sym}`;
}

/** Wydatki w walucie podróży. */
export const spent = (t: Trip, rates: Rates) => t.expenses.reduce((s, e) => s + convert(e.amount, e.currency, t.currency, rates), 0);

/** Szacowane koszty z planu (w walucie podróży, dla całej grupy). */
export const planned = (t: Trip) => t.days.reduce((s, d) => s + d.items.reduce((x, i) => x + i.cost, 0), 0);
