"use client";

/**
 * Budżet: szacunek z planu, wydatki (w dowolnej walucie, przeliczane kursem NBP), podział na
 * kategorie i rozliczenie między osobami, które płaciły (kto komu ile oddaje przy równym podziale).
 */
import { Plus, Receipt, Trash2 } from "lucide-react";
import React, { useState } from "react";
import { Button, Card, Empty, Field, IconButton, Modal, Progress } from "@/components/ui";
import { useRates } from "@/hooks/api";
import { CURRENCIES, EXPENSE_CATEGORIES } from "@/lib/catalog";
import { convert, formatMoney, planned, spent, type Rates } from "@/lib/money";
import { formatDay, plural, todayIso, uid } from "@/lib/util";
import type { Expense, ExpenseCategory, Trip } from "@/types/trip";

type Update = (fn: (t: Trip) => Trip) => void;

/** Minimalna liczba przelewów, żeby wszyscy wydali tyle samo. */
function settle(trip: Trip, rates: Rates, people: string[]) {
  const paid = new Map<string, number>(people.map((p) => [p, 0]));
  for (const e of trip.expenses) if (e.paidBy) paid.set(e.paidBy, (paid.get(e.paidBy) ?? 0) + convert(e.amount, e.currency, trip.currency, rates));
  const names = [...paid.keys()];
  if (names.length < 2) return [];
  const share = [...paid.values()].reduce((a, b) => a + b, 0) / names.length;
  const bal = names.map((n) => ({ n, v: paid.get(n)! - share }));
  const debtors = bal.filter((b) => b.v < -0.5).sort((a, b) => a.v - b.v);
  const creditors = bal.filter((b) => b.v > 0.5).sort((a, b) => b.v - a.v);
  const out: { from: string; to: string; amount: number }[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const x = Math.min(-debtors[i].v, creditors[j].v);
    out.push({ from: debtors[i].n, to: creditors[j].n, amount: x });
    debtors[i].v += x;
    creditors[j].v -= x;
    if (debtors[i].v > -0.5) i++;
    if (creditors[j].v < 0.5) j++;
  }
  return out;
}

export function BudgetTab({ trip, update, people, me }: { trip: Trip; update: Update; people: string[]; me: string }) {
  const { rates, date, source } = useRates();
  const [adding, setAdding] = useState<Expense | null>(null);
  const plan = planned(trip);
  const total = spent(trip, rates);
  const limit = trip.budget;
  const payers = [...new Set([...people, ...trip.expenses.map((e) => e.paidBy).filter(Boolean)])];
  const transfers = settle(trip, rates, payers);
  const byCat = (Object.keys(EXPENSE_CATEGORIES) as ExpenseCategory[])
    .map((c) => ({ c, v: trip.expenses.filter((e) => e.category === c).reduce((s, e) => s + convert(e.amount, e.currency, trip.currency, rates), 0) }))
    .filter((x) => x.v > 0)
    .sort((a, b) => b.v - a.v);
  const sorted = [...trip.expenses].sort((a, b) => b.date.localeCompare(a.date));

  const fresh = (): Expense => ({ id: uid("exp"), title: "", amount: 0, currency: trip.currency, category: "food", date: todayIso(), paidBy: me });

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Szacunek z planu" value={formatMoney(plan, trip.currency)} hint={`bilety i jedzenie z planu dnia, ok. ${formatMoney(plan / trip.travelers, trip.currency)} / os.`} />
        <Stat label="Wydane" value={formatMoney(total, trip.currency)} hint={`${formatMoney(total / trip.travelers, trip.currency)} na osobę`} />
        <Card className="p-4">
          <p className="text-xs text-muted">Budżet</p>
          {limit > 0 ? (
            <>
              <p className="mt-1 font-display text-2xl font-semibold">{formatMoney(limit - total, trip.currency)}</p>
              <p className="text-xs text-muted">zostało z {formatMoney(limit, trip.currency)}</p>
              <Progress className="mt-2" value={(total / limit) * 100} tone={total > limit ? "bad" : total > limit * 0.85 ? "warn" : "ok"} />
            </>
          ) : (
            <p className="mt-1 text-sm text-muted">Bez limitu. Ustawisz go w ustawieniach podróży (ołówek w nagłówku).</p>
          )}
        </Card>
      </div>

      <Card className="p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold">Wydatki</h3>
          <Button variant="primary" size="sm" icon={<Plus className="size-3.5" />} onClick={() => setAdding(fresh())}>Dodaj wydatek</Button>
        </div>
        {!sorted.length ? (
          <Empty icon={<Receipt className="size-5" />} title="Brak wydatków">
            Zapisuj bilety, noclegi i rachunki. Kwoty w obcej walucie przeliczymy kursem NBP.
          </Empty>
        ) : (
          <ul className="divide-y divide-line">
            {sorted.map((e) => (
              <li key={e.id} className="flex items-center gap-3 py-2.5">
                <span className="text-lg" title={EXPENSE_CATEGORIES[e.category].label}>{EXPENSE_CATEGORIES[e.category].emoji}</span>
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setAdding(e)}>
                  <p className="truncate text-sm font-medium hover:underline">{e.title}</p>
                  <p className="text-xs text-muted">{formatDay(e.date)}{e.paidBy ? ` · płacił(a) ${e.paidBy}` : ""}</p>
                </button>
                <div className="text-right">
                  <p className="text-sm font-medium tabular-nums">{formatMoney(e.amount, e.currency)}</p>
                  {e.currency !== trip.currency && <p className="text-[11px] text-muted">≈ {formatMoney(convert(e.amount, e.currency, trip.currency, rates), trip.currency)}</p>}
                </div>
                <IconButton label="Usuń wydatek" onClick={() => update((t) => ({ ...t, expenses: t.expenses.filter((x) => x.id !== e.id) }))}>
                  <Trash2 className="size-4" />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-[11px] text-muted">
          {source === "nbp" ? `Kursy średnie NBP${date ? ` z ${date}` : ""}.` : source === "loading" ? "Wczytywanie kursów…" : "NBP chwilowo niedostępny: kursy przybliżone."}
        </p>
      </Card>

      {(byCat.length > 0 || transfers.length > 0) && (
        <div className="grid gap-4 md:grid-cols-2">
          {byCat.length > 0 && (
            <Card className="p-4">
              <h3 className="mb-3 font-display text-base font-semibold">Na co idą pieniądze</h3>
              <ul className="space-y-2.5">
                {byCat.map(({ c, v }) => (
                  <li key={c}>
                    <div className="flex justify-between text-sm">
                      <span>{EXPENSE_CATEGORIES[c].emoji} {EXPENSE_CATEGORIES[c].label}</span>
                      <span className="font-medium tabular-nums">{formatMoney(v, trip.currency)}</span>
                    </div>
                    <Progress className="mt-1" value={(v / total) * 100} />
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {transfers.length > 0 && (
            <Card className="p-4">
              <h3 className="font-display text-base font-semibold">Rozliczenie</h3>
              <p className="mb-3 text-xs text-muted">Przy równym podziale wszystkich wydatków między {plural(payers.length, ["osobę", "osoby", "osób"])}.</p>
              <ul className="space-y-2 text-sm">
                {transfers.map((t, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 rounded-xl bg-sunken px-3 py-2">
                    <span><strong>{t.from}</strong> oddaje <strong>{t.to}</strong></span>
                    <span className="font-semibold tabular-nums">{formatMoney(t.amount, trip.currency)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}

      {adding && (
        <ExpenseForm
          initial={adding}
          isNew={!trip.expenses.some((e) => e.id === adding.id)}
          payers={payers}
          onClose={() => setAdding(null)}
          onSave={(e) => {
            update((t) => ({ ...t, expenses: t.expenses.some((x) => x.id === e.id) ? t.expenses.map((x) => (x.id === e.id ? e : x)) : [...t.expenses, e] }));
            setAdding(null);
          }}
        />
      )}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 font-display text-2xl font-semibold">{value}</p>
      <p className="text-xs text-muted">{hint}</p>
    </Card>
  );
}

function ExpenseForm({ initial, isNew, payers, onSave, onClose }: { initial: Expense; isNew: boolean; payers: string[]; onSave: (e: Expense) => void; onClose: () => void }) {
  const [e, setE] = useState(initial);
  const set = <K extends keyof Expense>(k: K, v: Expense[K]) => setE((x) => ({ ...x, [k]: v }));
  return (
    <Modal
      title={isNew ? "Nowy wydatek" : "Edytuj wydatek"}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Anuluj</Button>
          <Button type="submit" form="exp-form" variant="primary">Zapisz</Button>
        </>
      }
    >
      <form
        id="exp-form"
        className="space-y-3"
        onSubmit={(ev) => {
          ev.preventDefault();
          if (e.title.trim() && e.amount > 0) onSave({ ...e, title: e.title.trim() });
        }}
      >
        <Field label="Za co?">
          <input className="field" value={e.title} onChange={(x) => set("title", x.target.value)} placeholder="np. Kolacja w Cervejaria Ramiro" maxLength={120} required autoFocus />
        </Field>
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <Field label="Kwota">
            <input className="field" type="number" min={0.01} step="any" value={e.amount || ""} onChange={(x) => set("amount", Number(x.target.value) || 0)} required />
          </Field>
          <Field label="Waluta">
            <select className="field" value={e.currency} onChange={(x) => set("currency", x.target.value)}>
              {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Kategoria">
            <select className="field" value={e.category} onChange={(x) => set("category", x.target.value as ExpenseCategory)}>
              {(Object.keys(EXPENSE_CATEGORIES) as ExpenseCategory[]).map((c) => (
                <option key={c} value={c}>{EXPENSE_CATEGORIES[c].emoji} {EXPENSE_CATEGORIES[c].label}</option>
              ))}
            </select>
          </Field>
          <Field label="Data">
            <input className="field" type="date" value={e.date} onChange={(x) => set("date", x.target.value)} />
          </Field>
        </div>
        <Field label="Kto płacił?" hint="Wpisz dowolne imię, jeśli tej osoby nie ma na liście">
          <input className="field" list="payers" value={e.paidBy} onChange={(x) => set("paidBy", x.target.value)} maxLength={60} />
          <datalist id="payers">{payers.map((p) => <option key={p} value={p} />)}</datalist>
        </Field>
      </form>
    </Modal>
  );
}
