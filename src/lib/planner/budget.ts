/** Szacunek budżetu: dzienna stawka na osobę (preset miasta albo średnia dla stylu wyjazdu). */
import { convert } from "@/lib/money";
import { findPreset } from "@/lib/presets";
import { tripDays, todayIso, uid } from "@/lib/util";
import type { Expense, ExpenseCategory, Trip, TripType } from "@/types/trip";

const DAILY_PLN: Record<TripType, number> = {
  "city-break": 380,
  beach: 350,
  mountains: 260,
  roadtrip: 320,
  winter: 450,
  business: 500,
};

const SPLIT: { category: ExpenseCategory; share: number; label: string }[] = [
  { category: "accommodation", share: 0.38, label: "Noclegi" },
  { category: "food", share: 0.25, label: "Jedzenie" },
  { category: "transport", share: 0.2, label: "Transport" },
  { category: "attractions", share: 0.12, label: "Atrakcje" },
];

export interface BudgetEstimate {
  days: number;
  total: number;
  perPerson: number;
  perDay: number;
  parts: { category: ExpenseCategory; label: string; amount: number }[];
  buffer: number;
}

export function estimateBudget(trip: Trip): BudgetEstimate {
  const days = tripDays(trip);
  const preset = findPreset(trip.destination);
  const daily = preset
    ? convert(preset.dailyBudgetPerPerson, preset.currency, trip.currency)
    : convert(DAILY_PLN[trip.tripType], "PLN", trip.currency);
  const total = Math.round(daily * days * trip.travelers);
  const parts = SPLIT.map((s) => ({ category: s.category, label: s.label, amount: Math.round(total * s.share) }));
  return {
    days,
    total,
    perPerson: Math.round(total / trip.travelers),
    perDay: Math.round(total / days),
    parts,
    buffer: Math.max(0, total - parts.reduce((s, p) => s + p.amount, 0)),
  };
}

/** Szacunek jako planowane (nieopłacone) wydatki. */
export function estimateAsExpenses(trip: Trip, est: BudgetEstimate): Expense[] {
  return est.parts.map((p) => ({
    id: uid("exp"),
    title: `Szacunek: ${p.label}`,
    amount: p.amount,
    currency: trip.currency,
    category: p.category,
    date: trip.startDate || todayIso(),
    paid: false,
    notes: "Wyliczenie asystenta TripPilot",
  }));
}
