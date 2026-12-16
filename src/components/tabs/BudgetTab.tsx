"use client";

import { ArrowLeftRight, Check, Pencil, Plus, Receipt, Sparkles, Trash2 } from "lucide-react";
import React, { useEffect, useState } from "react";
import { Badge, Button, Card, cx, Empty, IconButton, Progress, SectionTitle } from "@/components/ui";
import type { TripUpdater } from "@/hooks/useTrips";
import { CURRENCIES, EXPENSE_CATEGORIES } from "@/lib/catalog";
import { convert, formatMoney, plannedCosts, ratesInfo, refreshRates, totalSpent, type RatesInfo } from "@/lib/money";
import { todayIso, uid } from "@/lib/util";
import type { CurrencyCode, ExpenseCategory, Trip } from "@/types/trip";

const PLAN_EXPENSE_TITLE = "Koszty z planu dnia";

export function BudgetTab({ trip, update, ask }: { trip: Trip; update: TripUpdater; ask: (p: string) => void }) {
  const [rates, setRates] = useState<RatesInfo>(ratesInfo());
  useEffect(() => {
    refreshRates().then((r) => setRates({ ...r }));
  }, []);

  const m = (n: number) => formatMoney(n, trip.currency);
  const spent = totalSpent(trip);
  const paid = totalSpent(trip, true);
  const limit = trip.budgetLimit;
  const pct = limit > 0 ? (spent / limit) * 100 : 0;
  const fromPlan = plannedCosts(trip);

  const byCat = (Object.keys(EXPENSE_CATEGORIES) as ExpenseCategory[])
    .map((c) => ({ c, sum: trip.expenses.filter((e) => e.category === c).reduce((s, e) => s + convert(e.amount, e.currency, trip.currency), 0) }))
    .filter((x) => x.sum > 0)
    .sort((a, b) => b.sum - a.sum);

  function syncPlan() {
    update((t) => {
      const rest = t.expenses.filter((e) => e.title !== PLAN_EXPENSE_TITLE);
      if (fromPlan <= 0) return { ...t, expenses: rest };
      return {
        ...t,
        expenses: [...rest, { id: uid("exp"), title: PLAN_EXPENSE_TITLE, amount: Math.round(fromPlan), currency: t.currency, category: "attractions", date: t.startDate || todayIso(), paid: false, notes: "Suma szacowanych kosztów punktów planu" }],
      };
    });
  }

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-muted">Wydatki razem</p>
            <p className="font-display text-3xl font-semibold">{m(spent)}</p>
            <p className="mt-0.5 text-xs text-muted">opłacone {m(paid)} · planowane {m(spent - paid)}</p>
          </div>
          <LimitEditor trip={trip} update={update} />
        </div>
        {limit > 0 ? (
          <>
            <Progress className="mt-4 h-2" value={pct} tone={pct > 100 ? "bad" : pct > 85 ? "warn" : "brand"} />
            <p className={cx("mt-2 text-xs", pct > 100 ? "font-medium text-bad" : "text-muted")}>
              {pct > 100 ? `Przekroczono o ${m(spent - limit)}` : `Zostało ${m(limit - spent)} (${Math.round(100 - pct)}%)`}
              {trip.travelers > 1 && ` · ${m(spent / trip.travelers)} na osobę`}
            </p>
          </>
        ) : (
          <button type="button" onClick={() => ask("Policz budżet")} className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-ai hover:underline">
            <Sparkles className="size-4" /> Niech asystent oszacuje budżet
          </button>
        )}
        {byCat.length > 0 && (
          <div className="mt-5">
            <div className="flex h-2.5 overflow-hidden rounded-full bg-chip">
              {byCat.map(({ c, sum }) => (
                <div key={c} style={{ width: `${(sum / spent) * 100}%`, background: EXPENSE_CATEGORIES[c].color }} title={`${EXPENSE_CATEGORIES[c].label}: ${m(sum)}`} />
              ))}
            </div>
            <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1">
              {byCat.map(({ c, sum }) => (
                <span key={c} className="flex items-center gap-1.5 text-xs text-ink-2">
                  <span className="size-2 rounded-full" style={{ background: EXPENSE_CATEGORIES[c].color }} />
                  {EXPENSE_CATEGORIES[c].label} <span className="text-muted">{m(sum)}</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </Card>

      <ExpenseForm trip={trip} update={update} />

      {fromPlan > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-brand-soft px-4 py-3 text-sm">
          <span className="text-brand-ink">Punkty planu kosztują łącznie ok. <strong>{m(fromPlan)}</strong>.</span>
          <Button size="sm" variant="secondary" onClick={syncPlan}>
            {trip.expenses.some((e) => e.title === PLAN_EXPENSE_TITLE) ? "Zaktualizuj w budżecie" : "Dodaj do budżetu"}
          </Button>
        </div>
      )}

      <div>
        <SectionTitle>Wydatki ({trip.expenses.length})</SectionTitle>
        {trip.expenses.length === 0 ? (
          <Empty icon={<Receipt className="size-5" />} title="Brak wydatków">Dodaj loty, nocleg i bilety. Kwoty w obcych walutach przeliczę po kursie NBP.</Empty>
        ) : (
          <Card className="divide-y divide-line">
            {[...trip.expenses].sort((a, b) => b.date.localeCompare(a.date)).map((e) => {
              const cat = EXPENSE_CATEGORIES[e.category];
              return (
                <div key={e.id} className="flex items-center gap-3 px-4 py-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl text-base" style={{ background: `${cat.color}1f` }}>{cat.emoji}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">{e.title}</p>
                    <p className="text-xs text-muted">
                      {cat.label} · {new Date(`${e.date}T00:00:00`).toLocaleDateString("pl-PL", { day: "numeric", month: "short" })}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold tabular-nums">{formatMoney(e.amount, e.currency)}</p>
                    {e.currency !== trip.currency && <p className="text-[11px] text-muted">≈ {m(convert(e.amount, e.currency, trip.currency))}</p>}
                  </div>
                  <button type="button" onClick={() => update((t) => ({ ...t, expenses: t.expenses.map((x) => (x.id === e.id ? { ...x, paid: !x.paid } : x)) }))} title="Zmień status">
                    <Badge tone={e.paid ? "ok" : "warn"}>{e.paid ? "opłacone" : "planowane"}</Badge>
                  </button>
                  <IconButton label="Usuń wydatek" className="hover:text-bad" onClick={() => update((t) => ({ ...t, expenses: t.expenses.filter((x) => x.id !== e.id) }))}>
                    <Trash2 className="size-4" />
                  </IconButton>
                </div>
              );
            })}
          </Card>
        )}
      </div>

      <Converter trip={trip} rates={rates} />
    </div>
  );
}

function LimitEditor({ trip, update }: { trip: Trip; update: TripUpdater }) {
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState("");
  if (!edit) {
    return (
      <button type="button" onClick={() => { setV(trip.budgetLimit ? String(trip.budgetLimit) : ""); setEdit(true); }} className="group text-right">
        <p className="text-xs font-medium text-muted">Limit</p>
        <p className="flex items-center justify-end gap-1.5 font-display text-lg font-semibold">
          {trip.budgetLimit > 0 ? formatMoney(trip.budgetLimit, trip.currency) : "ustaw"}
          <Pencil className="size-3.5 text-muted group-hover:text-ink" />
        </p>
      </button>
    );
  }
  const save = () => {
    update((t) => ({ ...t, budgetLimit: Math.max(0, Math.min(1e9, Number(v.replace(",", ".")) || 0)) }));
    setEdit(false);
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }} className="flex items-center gap-2">
      <input autoFocus inputMode="decimal" className="field w-32" value={v} onChange={(e) => setV(e.target.value)} placeholder={`Limit (${trip.currency})`} onKeyDown={(e) => e.key === "Escape" && setEdit(false)} />
      <IconButton label="Zapisz limit" type="submit" className="bg-brand text-on-brand hover:bg-brand-hover hover:text-on-brand"><Check className="size-4" /></IconButton>
    </form>
  );
}

function ExpenseForm({ trip, update }: { trip: Trip; update: TripUpdater }) {
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>(trip.currency);
  const [category, setCategory] = useState<ExpenseCategory>("food");
  const [paid, setPaid] = useState(true);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const value = Number(amount.replace(",", "."));
    if (!title.trim() || !Number.isFinite(value) || value <= 0) return;
    update((t) => ({
      ...t,
      expenses: [...t.expenses, { id: uid("exp"), title: title.trim().slice(0, 300), amount: Math.min(value, 1e9), currency, category, date: todayIso(), paid }],
    }));
    setTitle("");
    setAmount("");
  }

  return (
    <Card className="p-4">
      <form onSubmit={submit} className="grid gap-2 sm:grid-cols-[1fr_110px_90px_170px_auto]">
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Nowy wydatek, np. Bilety lotnicze" maxLength={300} aria-label="Nazwa wydatku" />
        <input className="field" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Kwota" aria-label="Kwota" />
        <select className="field" value={currency} onChange={(e) => setCurrency(e.target.value as CurrencyCode)} aria-label="Waluta">
          {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select className="field" value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)} aria-label="Kategoria">
          {Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v.emoji} {v.label}</option>)}
        </select>
        <Button variant="primary" type="submit" icon={<Plus className="size-4" />}>Dodaj</Button>
        <label className="flex items-center gap-2 text-xs text-ink-2 sm:col-span-5">
          <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} /> Już opłacone
        </label>
      </form>
    </Card>
  );
}

function Converter({ trip, rates }: { trip: Trip; rates: RatesInfo }) {
  const [amount, setAmount] = useState("100");
  const [from, setFrom] = useState<CurrencyCode>(trip.currency);
  const [to, setTo] = useState<CurrencyCode>(trip.currency === "PLN" ? "EUR" : "PLN");
  const value = Number(amount.replace(",", ".")) || 0;
  return (
    <Card className="p-4">
      <SectionTitle>Przelicznik walut</SectionTitle>
      <div className="flex flex-wrap items-center gap-2">
        <input className="field w-28" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Kwota do przeliczenia" />
        <select className="field w-24" value={from} onChange={(e) => setFrom(e.target.value as CurrencyCode)} aria-label="Z waluty">
          {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
        </select>
        <IconButton label="Zamień waluty" onClick={() => { setFrom(to); setTo(from); }}><ArrowLeftRight className="size-4" /></IconButton>
        <select className="field w-24" value={to} onChange={(e) => setTo(e.target.value as CurrencyCode)} aria-label="Na walutę">
          {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
        </select>
        <p className="ml-1 font-display text-lg font-semibold">= {formatMoney(convert(value, from, to), to)}</p>
      </div>
      <p className="mt-2 text-[11px] text-muted">
        {rates.source === "nbp" ? `Kursy średnie NBP${rates.date ? ` z ${rates.date}` : ""}.` : "Kursy przybliżone (brak połączenia z NBP)."}
      </p>
    </Card>
  );
}
