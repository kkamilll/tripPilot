"use client";

/** Nowa podróż albo edycja podstawowych danych (cel, daty, osoby, styl). */
import { Loader2, Sparkles } from "lucide-react";
import React, { useState } from "react";
import { PlaceSearch, type PlaceHit } from "@/components/PlaceSearch";
import { Button, cx, Field, Modal } from "@/components/ui";
import { api } from "@/hooks/api";
import { BUDGET_LEVELS, CURRENCIES, currencyForCountry, INTERESTS, PACES } from "@/lib/catalog";
import { addDays, daysWord, MAX_TRIP_DAYS, todayIso, tripDates, uid } from "@/lib/util";
import { syncDays } from "@/lib/validate";
import type { Pace, Trip } from "@/types/trip";

export function newTrip(): Trip {
  const start = addDays(todayIso(), 14);
  const now = new Date().toISOString();
  return {
    id: uid("trip"),
    title: "",
    destination: "",
    country: "",
    countryCode: "",
    lat: null,
    lng: null,
    startDate: start,
    endDate: addDays(start, 2),
    travelers: 2,
    currency: "PLN",
    pace: "normal",
    interests: [],
    budgetLevel: 2,
    budget: 0,
    notes: "",
    days: [],
    expenses: [],
    packing: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function TripForm({
  initial,
  isNew,
  aiReady,
  onSave,
  onClose,
}: {
  initial: Trip;
  isNew: boolean;
  aiReady?: boolean;
  onSave: (t: Trip, opts: { planWithAi: boolean }) => Promise<void>;
  onClose: () => void;
}) {
  const [t, setT] = useState(initial);
  const [query, setQuery] = useState(initial.destination);
  const [planWithAi, setPlanWithAi] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = <K extends keyof Trip>(k: K, v: Trip[K]) => setT((x) => ({ ...x, [k]: v }));

  const dates = tripDates(t.startDate, t.endDate);
  const lostDays = initial.days.filter((d) => d.items.length && !dates.includes(d.date)).length;
  const tooLong = addDays(t.startDate, MAX_TRIP_DAYS - 1) < t.endDate;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    let trip = t;
    // Cel wpisany, ale niewybrany z listy: bierzemy pierwszy wynik wyszukiwania zamiast blokować zapis.
    if (trip.lat === null && query.trim().length >= 2) {
      setBusy(true);
      try {
        const hit = (await api<{ results: PlaceHit[] }>(`/api/places?${new URLSearchParams({ q: query.trim() })}`)).results[0];
        if (hit) {
          trip = {
            ...trip,
            destination: hit.name,
            country: hit.country,
            countryCode: hit.countryCode,
            lat: hit.lat,
            lng: hit.lng,
            currency: isNew ? currencyForCountry(hit.countryCode) : trip.currency,
          };
          setT(trip);
          setQuery(hit.name);
        }
      } catch (err) {
        setBusy(false);
        return setError(err instanceof Error ? err.message : "Nie udało się wyszukać celu podróży");
      }
      setBusy(false);
    }
    if (trip.lat === null || !trip.destination) return setError(query.trim() ? `Nie znaleziono „${query.trim()}” na mapie. Wpisz inną nazwę i wybierz z listy.` : "Wpisz, dokąd jedziesz");
    if (trip.endDate < trip.startDate) return setError("Data powrotu jest wcześniejsza niż wyjazdu");
    if (tooLong) return setError(`Podróż może trwać najwyżej ${MAX_TRIP_DAYS} dni`);
    if (lostDays && !window.confirm(`Po zmianie dat zniknie plan z ${daysWord(lostDays)}. Kontynuować?`)) return;
    setBusy(true);
    try {
      await onSave({ ...trip, title: trip.title.trim() || trip.destination, days: syncDays(trip.days, trip.startDate, trip.endDate) }, { planWithAi: isNew && !!aiReady && planWithAi });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nie udało się zapisać");
      setBusy(false);
    }
  }

  return (
    <Modal
      title={isNew ? "Nowa podróż" : "Ustawienia podróży"}
      onClose={onClose}
      wide
      footer={
        <>
          {error && <p role="alert" className="mr-auto self-center text-sm text-bad">{error}</p>}
          <Button onClick={onClose}>Anuluj</Button>
          <Button type="submit" form="trip-form" variant="primary" disabled={busy} icon={busy ? <Loader2 className="size-4 animate-spin" /> : undefined}>
            {isNew ? "Utwórz podróż" : "Zapisz"}
          </Button>
        </>
      }
    >
      <form id="trip-form" onSubmit={submit} className="space-y-4">
        <Field label="Dokąd jedziesz?" hint={t.lat !== null ? `📍 ${[t.destination, t.country].filter(Boolean).join(", ")}` : "Wpisz miasto lub region i wybierz z listy"}>
          <PlaceSearch
            value={query}
            autoFocus={isNew}
            placeholder="np. Lizbona, Kraków, Toskania"
            onChange={(v) => {
              setQuery(v);
              if (v !== t.destination) setT((x) => ({ ...x, lat: null, lng: null }));
            }}
            onPick={(p) => {
              setQuery(p.name);
              setT((x) => ({
                ...x,
                destination: p.name,
                country: p.country,
                countryCode: p.countryCode,
                lat: p.lat,
                lng: p.lng,
                currency: isNew ? currencyForCountry(p.countryCode) : x.currency,
                title: x.title,
              }));
            }}
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Wyjazd">
            <input
              className="field"
              type="date"
              value={t.startDate}
              required
              onChange={(e) => {
                const start = e.target.value;
                const len = Math.max(0, tripDates(t.startDate, t.endDate).length - 1);
                setT((x) => ({ ...x, startDate: start, endDate: isNew ? addDays(start, len) : x.endDate < start ? start : x.endDate }));
              }}
            />
          </Field>
          <Field label="Powrót" hint={dates.length ? daysWord(dates.length) : undefined}>
            <input className="field" type="date" value={t.endDate} min={t.startDate} required onChange={(e) => set("endDate", e.target.value)} />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Nazwa (opcjonalnie)">
            <input className="field" value={t.title} onChange={(e) => set("title", e.target.value)} placeholder={t.destination || "np. Majówka w Lizbonie"} maxLength={120} />
          </Field>
          <Field label="Liczba osób">
            <input className="field" type="number" min={1} max={50} value={t.travelers} onChange={(e) => set("travelers", Math.max(1, Math.min(50, Number(e.target.value) || 1)))} />
          </Field>
          <Field label="Waluta">
            <select className="field" value={t.currency} onChange={(e) => set("currency", e.target.value)}>
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
        </div>

        <Field label="Tempo zwiedzania" group>
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(PACES) as Pace[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => set("pace", p)}
                className={cx("rounded-xl border px-3 py-2 text-left transition-colors", t.pace === p ? "border-brand bg-brand-soft" : "border-line hover:border-line-strong")}
              >
                <span className="block text-sm font-medium">{PACES[p].label}</span>
                <span className="block text-[11px] text-muted">{PACES[p].hint}</span>
              </button>
            ))}
          </div>
        </Field>

        <Field label="Co lubicie? (AI dobierze do tego plan)" group>
          <div className="flex flex-wrap gap-1.5">
            {INTERESTS.map((i) => {
              const on = t.interests.includes(i);
              return (
                <button
                  key={i}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set("interests", on ? t.interests.filter((x) => x !== i) : [...t.interests, i])}
                  className={cx("rounded-full px-3 py-1 text-xs font-medium transition-colors", on ? "bg-brand text-on-brand" : "bg-chip text-ink-2 hover:text-ink")}
                >
                  {i}
                </button>
              );
            })}
          </div>
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Styl wydawania">
            <select className="field" value={t.budgetLevel} onChange={(e) => set("budgetLevel", Number(e.target.value) as 1 | 2 | 3)}>
              {([1, 2, 3] as const).map((b) => (
                <option key={b} value={b}>{BUDGET_LEVELS[b]}</option>
              ))}
            </select>
          </Field>
          <Field label={`Budżet całej podróży (${t.currency}, opcjonalnie)`}>
            <input className="field" type="number" min={0} step="any" value={t.budget || ""} onChange={(e) => set("budget", Math.max(0, Number(e.target.value) || 0))} placeholder="bez limitu" />
          </Field>
        </div>

        <Field label="Notatki (opcjonalnie)" hint="AI weźmie je pod uwagę, np. godziny przylotu i wylotu, adres noclegu, czego unikać.">
          <textarea className="field min-h-20" value={t.notes} onChange={(e) => set("notes", e.target.value)} maxLength={8000} placeholder="np. Przylot 1. dnia o 12:00, hotel przy Rossio, wylot ostatniego dnia o 18:00" />
        </Field>

        {isNew && aiReady && (
          <label className="flex items-center gap-2 rounded-xl bg-ai-soft px-3 py-2.5 text-sm text-ink">
            <input type="checkbox" checked={planWithAi} onChange={(e) => setPlanWithAi(e.target.checked)} />
            <Sparkles className="size-4 text-ai" /> Od razu ułóż plan wszystkich dni z AI
          </label>
        )}
      </form>
    </Modal>
  );
}
