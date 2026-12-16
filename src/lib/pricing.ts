/**
 * Szacunkowe ceny miejsc, gdy źródło nie podaje kwoty wprost:
 *  - poziom cen ($–$$$$) z Google / AI,
 *  - typ lokalu z mapy (kawiarnia, street food, restauracja, bar),
 *  - poziom cen w kraju (Portugalia ≠ Szwajcaria).
 * Kwoty bazowe są w EUR na osobę, wynik w walucie podróży dla wszystkich podróżnych.
 */
import { countryCodeByName } from "@/lib/guide/countries";
import { convert, formatMoney } from "@/lib/money";
import type { Trip } from "@/types/trip";

/** Mnożnik cen względem średniej strefy euro (1 = np. Hiszpania/Włochy). */
const COUNTRY_FACTOR: Record<string, number> = {
  ch: 1.8, no: 1.6, is: 1.7, dk: 1.4, se: 1.25, fi: 1.2, gb: 1.3, ie: 1.3, us: 1.4, ae: 1.3, jp: 0.95,
  fr: 1.1, nl: 1.15, be: 1.1, at: 1.05, de: 1.0, lu: 1.25, it: 1.0, es: 0.95, mt: 0.95, cy: 0.95,
  pt: 0.8, gr: 0.85, si: 0.85, hr: 0.9, ee: 0.85, lv: 0.8, lt: 0.75, cz: 0.75, sk: 0.75, pl: 0.7,
  hu: 0.7, ro: 0.6, bg: 0.6, me: 0.65, al: 0.55, tr: 0.6, ge: 0.5, ma: 0.5, eg: 0.4, th: 0.45,
};

export const countryFactor = (code?: string) => (code ? COUNTRY_FACTOR[code] ?? 1 : 1);

export const ccOf = (trip: Trip, cc?: string) => cc ?? countryCodeByName(trip.country);

/** „~25 zł/os.” — do wyświetlania przy miejscach. */
export function perPersonLabel(trip: Trip, total: number): string {
  return total > 0 ? `~${formatMoney(Math.round(total / Math.max(1, trip.travelers)), trip.currency)}/os.` : "";
}

/** Cena na osobę w EUR wg poziomu $ (1–4) i rodzaju miejsca. */
const LEVEL_EUR: Record<"food" | "drink" | "snack", [number, number, number, number, number]> = {
  //       0   $   $$  $$$  $$$$
  food: [0, 12, 25, 50, 100],
  drink: [0, 6, 12, 20, 35],
  snack: [0, 5, 9, 15, 25],
};

/** Typ lokalu z mapy → domyślna cena na osobę (EUR). */
const KIND_EUR: Record<string, number> = { restaurant: 25, street: 10, cafe: 7, sweet: 6, bar: 12, viewpoint: 0, attraction: 0 };

export type PriceKind = "food" | "drink" | "snack";

export function kindOfSpot(kind: string): PriceKind {
  return kind === "bar" ? "drink" : kind === "cafe" || kind === "sweet" || kind === "street" ? "snack" : "food";
}

/** Koszt dla całej grupy w walucie podróży z poziomu $ (1–4 lub „$$”). */
export function costFromLevel(trip: Trip, level: number | string | undefined, kind: PriceKind, cc?: string): number {
  const n = typeof level === "string" ? level.length : level ?? 0;
  if (!n) return 0;
  const eur = LEVEL_EUR[kind][Math.min(4, Math.max(1, n))] * countryFactor(ccOf(trip, cc));
  return Math.round(convert(eur * trip.travelers, "EUR", trip.currency));
}

/** Koszt dla grupy z typu lokalu z mapy. */
export function costFromSpotKind(trip: Trip, kind: string, cc?: string): number {
  const eur = (KIND_EUR[kind] ?? 0) * countryFactor(ccOf(trip, cc));
  return Math.round(convert(eur * trip.travelers, "EUR", trip.currency));
}

/** Koszt dla grupy z ceny na osobę w EUR (np. podanej przez AI). */
export function costFromEur(trip: Trip, eurPerPerson: number | undefined): number {
  if (!eurPerPerson || !Number.isFinite(eurPerPerson)) return 0;
  return Math.round(convert(eurPerPerson * trip.travelers, "EUR", trip.currency));
}
