"use client";

import { Backpack, CalendarDays, ChevronRight, ListChecks, Sparkles, Wallet } from "lucide-react";
import React from "react";
import { Card, cx, Progress, SectionTitle } from "@/components/ui";
import { WeatherStrip } from "@/components/WeatherStrip";
import { ACTIVITY_CATEGORIES, NOTE_TYPES } from "@/lib/catalog";
import { QUICK_PROMPTS } from "@/lib/assistant";
import { formatMoney, totalSpent } from "@/lib/money";
import { emptyDays } from "@/lib/planner/schedule";
import { dayLabel, daysUntil, daysWord, points, sortByTime, tripDays } from "@/lib/util";
import type { Trip } from "@/types/trip";
import type { TabId } from "@/components/TripView";

export function OverviewTab({ trip, ask, go }: { trip: Trip; ask: (p: string) => void; go: (t: TabId) => void }) {
  const days = tripDays(trip);
  const until = daysUntil(trip.startDate);
  const spent = totalSpent(trip);
  const budgetPct = trip.budgetLimit > 0 ? (spent / trip.budgetLimit) * 100 : 0;
  const packed = trip.packing.filter((p) => p.packed).length;
  const empty = emptyDays(trip.itinerary, days);
  const plannedDays = days - empty.length;

  let countdown = "Bez dat";
  if (until !== null) {
    const end = daysUntil(trip.endDate || trip.startDate) ?? until;
    if (until > 1) countdown = `za ${daysWord(until)}`;
    else if (until === 1) countdown = "jutro";
    else if (until === 0) countdown = "dziś";
    else if (end >= 0) countdown = `dzień ${1 - until} z ${days}`;
    else countdown = "zakończona";
  }

  const stats = [
    { icon: CalendarDays, label: "Wyjazd", value: countdown, sub: daysWord(days), tab: "plan" as TabId },
    { icon: ListChecks, label: "Plan", value: `${plannedDays}/${days} dni`, sub: points(trip.itinerary.length), pct: (plannedDays / days) * 100, tab: "plan" as TabId },
    {
      icon: Wallet,
      label: "Budżet",
      value: formatMoney(spent, trip.currency),
      sub: trip.budgetLimit > 0 ? `z ${formatMoney(trip.budgetLimit, trip.currency)}` : "limit nieustawiony",
      pct: budgetPct,
      tone: budgetPct > 100 ? "bad" : budgetPct > 85 ? "warn" : "brand",
      tab: "budget" as TabId,
    },
    { icon: Backpack, label: "Pakowanie", value: `${packed}/${trip.packing.length}`, sub: trip.packing.length ? "spakowane" : "lista pusta", pct: trip.packing.length ? (packed / trip.packing.length) * 100 : 0, tone: "ok", tab: "packing" as TabId },
  ] as const;

  const next = sortByTime(trip.itinerary.filter((i) => !i.done)).slice(0, 5);
  const bookings = trip.notes.filter((n) => n.type !== "note").slice(0, 4);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <button key={s.label} type="button" onClick={() => go(s.tab)} className="group rounded-2xl border border-line bg-panel p-4 text-left transition-colors hover:border-line-strong">
            <div className="flex items-center justify-between text-xs font-medium text-muted">
              <span className="flex items-center gap-1.5"><s.icon className="size-3.5" /> {s.label}</span>
              <ChevronRight className="size-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
            </div>
            <p className="mt-2 truncate font-display text-xl font-semibold text-ink">{s.value}</p>
            <p className="truncate text-xs text-muted">{s.sub}</p>
            {"pct" in s && <Progress className="mt-3" value={s.pct} tone={"tone" in s ? s.tone : "brand"} />}
          </button>
        ))}
      </div>

      <Card className="p-4">
        <SectionTitle>
          <span className="flex items-center gap-2"><Sparkles className="size-4 text-ai" /> Asystent</span>
        </SectionTitle>
        <div className="flex flex-wrap gap-2">
          {empty.length > 0 && (
            <button type="button" onClick={() => ask(`Zaplanuj dzień ${empty[0]}`)} className="rounded-full bg-ai px-3 py-1.5 text-xs font-semibold text-white hover:brightness-110">
              Zaplanuj dzień {empty[0]}
            </button>
          )}
          {QUICK_PROMPTS.map((q) => (
            <button key={q.label} type="button" onClick={() => ask(q.prompt)} className="rounded-full bg-ai-soft px-3 py-1.5 text-xs font-medium text-ai hover:brightness-95">
              {q.label}
            </button>
          ))}
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-4">
          <SectionTitle action={<button className="text-xs font-medium text-brand-ink hover:underline" onClick={() => go("plan")}>Cały plan</button>}>Najbliższe punkty</SectionTitle>
          {next.length === 0 ? (
            <p className="text-sm text-muted">{trip.itinerary.length ? "Wszystko odhaczone. 🎉" : "Plan jest jeszcze pusty."}</p>
          ) : (
            <ul className="divide-y divide-line">
              {next.map((i) => (
                <li key={i.id} className="flex items-center gap-3 py-2">
                  <span className="w-[4.5rem] shrink-0 text-xs text-muted">
                    {trip.startDate ? dayLabel(trip.startDate, i.day).split(",")[0] : `D${i.day}`} · {i.time}
                  </span>
                  <span className="text-base">{ACTIVITY_CATEGORIES[i.category].emoji}</span>
                  <span className="min-w-0 truncate text-sm text-ink">{i.title}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-4">
          <WeatherStrip trip={trip} />
        </Card>
      </div>

      <Card className="p-4">
        <SectionTitle action={<button className="text-xs font-medium text-brand-ink hover:underline" onClick={() => go("notes")}>Notatki</button>}>Rezerwacje</SectionTitle>
        {bookings.length === 0 ? (
          <p className="text-sm text-muted">Zapisz lot, nocleg i bilety w Notatkach. Będą tu pod ręką.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {bookings.map((n) => (
              <div key={n.id} className="flex items-center gap-3 rounded-xl bg-sunken px-3 py-2.5">
                <span className="text-lg">{NOTE_TYPES[n.type].emoji}</span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">{n.title}</p>
                  <p className={cx("truncate text-xs", n.referenceCode ? "font-mono text-brand-ink" : "text-muted")}>{n.referenceCode || NOTE_TYPES[n.type].label}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
