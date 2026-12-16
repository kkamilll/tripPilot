"use client";

import { Check, Loader2, MapPin, Sparkles } from "lucide-react";
import React, { useState } from "react";
import { PlaceSearch } from "@/components/PlaceSearch";
import { Button, cx, Field, Modal } from "@/components/ui";
import { currencyForCountry, searchPlaces, type Place } from "@/lib/api/geocode";
import { COVER_IDS, coverStyle, CURRENCIES, TRIP_EMOJIS, TRIP_TYPES, WEATHER_TYPES } from "@/lib/catalog";
import { DESTINATION_PRESETS, findPreset } from "@/lib/presets";
import { applyDraft, createTrip, draftFromTrip, type TripDraft } from "@/lib/tripFactory";
import { addDays, MAX_TRIP_DAYS, parseDate, todayIso } from "@/lib/util";
import type { CurrencyCode, Trip, TripType, WeatherType } from "@/types/trip";

function emptyDraft(): TripDraft {
  const start = addDays(todayIso(), 30);
  return {
    title: "",
    destination: "",
    country: "",
    emoji: "",
    coverGradient: COVER_IDS[Math.floor(Math.random() * COVER_IDS.length)],
    startDate: start,
    endDate: addDays(start, 3),
    travelers: 2,
    tripType: "city-break",
    weather: "mild",
    currency: "EUR",
    budgetLimit: 0,
  };
}

export function TripForm({ trip, onClose, onSave }: { trip?: Trip; onClose: () => void; onSave: (t: Trip) => void }) {
  const editing = !!trip;
  const [d, setD] = useState<TripDraft>(() => (trip ? draftFromTrip(trip) : emptyDraft()));
  const [placeLabel, setPlaceLabel] = useState<string | null>(trip?.locationVerified ? trip.destination : null);
  const [currencyTouched, setCurrencyTouched] = useState(editing);
  const [autofill, setAutofill] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof TripDraft>(k: K, v: TripDraft[K]) => setD((p) => ({ ...p, [k]: v }));

  function pickPlace(p: Place) {
    const cur = currencyForCountry(p.countryCode);
    setD((prev) => ({
      ...prev,
      destination: p.name,
      country: p.country ?? prev.country,
      location: { lat: p.lat, lng: p.lng },
      ...(cur && !currencyTouched ? { currency: cur } : {}),
    }));
    setPlaceLabel(p.label);
  }

  function pickPreset(name: string) {
    const p = findPreset(name);
    if (!p) return;
    setD((prev) => ({
      ...prev,
      destination: p.name,
      country: p.country,
      location: { lat: p.lat, lng: p.lng },
      tripType: p.defaultType,
      weather: p.defaultWeather,
      emoji: p.emoji,
      ...(!currencyTouched ? { currency: p.currency } : {}),
    }));
    setPlaceLabel(`${p.name}, ${p.country}`);
  }

  const startOk = !!parseDate(d.startDate);
  const span = startOk && parseDate(d.endDate) ? (parseDate(d.endDate)!.getTime() - parseDate(d.startDate)!.getTime()) / 86_400_000 + 1 : 0;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!d.destination.trim()) return setError("Podaj cel podróży.");
    if (d.startDate && d.endDate && d.endDate < d.startDate) return setError("Powrót nie może być przed wyjazdem.");
    if (span > MAX_TRIP_DAYS) return setError(`Maksymalnie ${MAX_TRIP_DAYS} dni.`);
    setBusy(true);
    setError(null);
    try {
      let draft = d;
      // Wpisane ręcznie, bez wyboru z listy: spróbuj znaleźć miejsce na mapie.
      if (!draft.location) {
        const preset = findPreset(draft.destination);
        if (preset) draft = { ...draft, location: { lat: preset.lat, lng: preset.lng }, country: draft.country || preset.country };
        else {
          const hit = (await searchPlaces(`${draft.destination} ${draft.country}`.trim(), { limit: 1 }).catch(() => []))[0];
          if (hit) {
            draft = { ...draft, location: { lat: hit.lat, lng: hit.lng }, country: draft.country || hit.country || "" };
            const cur = currencyForCountry(hit.countryCode);
            if (cur && !currencyTouched) draft.currency = cur;
          }
        }
      }
      onSave(trip ? applyDraft(trip, draft) : await createTrip(draft, autofill));
    } catch {
      setError("Coś poszło nie tak. Spróbuj ponownie.");
      setBusy(false);
    }
  }

  return (
    <Modal
      title={editing ? "Edytuj podróż" : "Nowa podróż"}
      onClose={onClose}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Anuluj</Button>
          <Button variant="primary" type="submit" form="trip-form" disabled={busy} icon={busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}>
            {busy ? (autofill && !editing ? "Przygotowuję plan…" : "Zapisuję…") : editing ? "Zapisz zmiany" : "Utwórz podróż"}
          </Button>
        </>
      }
    >
      <form id="trip-form" onSubmit={submit} className="space-y-5">
        {!editing && (
          <div>
            <p className="mb-2 text-xs font-medium text-muted">Szybki start</p>
            <div className="no-scrollbar flex gap-2 overflow-x-auto">
              {DESTINATION_PRESETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => pickPreset(p.name)}
                  className={cx(
                    "shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                    d.destination === p.name ? "border-brand bg-brand-soft text-brand-ink" : "border-line text-ink-2 hover:border-line-strong"
                  )}
                >
                  {p.emoji} {p.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
          <Field
            label="Dokąd jedziesz?"
            hint={
              placeLabel ? (
                <span className="inline-flex items-center gap-1 text-ok"><MapPin className="size-3" /> {placeLabel}</span>
              ) : (
                "Wpisz i naciśnij Enter, żeby znaleźć miejsce na mapie."
              )
            }
          >
            <PlaceSearch
              key={editing ? "edit" : "new"}
              initial={d.destination}
              placeholder="np. Lizbona, Madera, Bieszczady"
              onPick={pickPlace}
              onQueryChange={(q) => {
                setD((p) => ({ ...p, destination: q, location: undefined }));
                setPlaceLabel(null);
              }}
            />
          </Field>
          <Field label="Kraj">
            <input className="field" value={d.country} onChange={(e) => set("country", e.target.value)} placeholder="np. Portugalia" maxLength={120} />
          </Field>
        </div>

        <Field label="Nazwa (opcjonalnie)">
          <input className="field" value={d.title} onChange={(e) => set("title", e.target.value)} placeholder={d.destination ? `${d.destination}: ${TRIP_TYPES[d.tripType].label}` : "np. Majówka w Lizbonie"} maxLength={120} />
        </Field>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="Wyjazd">
            <input
              type="date"
              className="field"
              value={d.startDate}
              onChange={(e) => {
                const s = e.target.value;
                setD((p) => ({ ...p, startDate: s, endDate: !p.endDate || p.endDate < s ? s : p.endDate }));
              }}
            />
          </Field>
          <Field label="Powrót" hint={span > 0 ? `${span} ${span === 1 ? "dzień" : "dni"}` : undefined}>
            <input type="date" className="field" value={d.endDate} min={d.startDate || undefined} onChange={(e) => set("endDate", e.target.value)} />
          </Field>
          <Field label="Osoby">
            <input type="number" className="field" min={1} max={100} value={d.travelers} onChange={(e) => set("travelers", Math.max(1, Math.min(100, Number(e.target.value) || 1)))} />
          </Field>
          <Field label="Waluta">
            <select
              className="field"
              value={d.currency}
              onChange={(e) => {
                setCurrencyTouched(true);
                set("currency", e.target.value as CurrencyCode);
              }}
            >
              {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Styl wyjazdu">
            <select className="field" value={d.tripType} onChange={(e) => set("tripType", e.target.value as TripType)}>
              {Object.entries(TRIP_TYPES).map(([k, v]) => <option key={k} value={k}>{v.emoji} {v.label}</option>)}
            </select>
          </Field>
          <Field label="Spodziewana pogoda">
            <select className="field" value={d.weather} onChange={(e) => set("weather", e.target.value as WeatherType)}>
              {Object.entries(WEATHER_TYPES).map(([k, v]) => <option key={k} value={k}>{v.emoji} {v.label}</option>)}
            </select>
          </Field>
          <Field label={`Budżet (${d.currency})`} hint={!editing && !d.budgetLimit ? "0 = asystent oszacuje" : undefined}>
            <input type="number" className="field" min={0} step="any" value={d.budgetLimit || ""} placeholder="0" onChange={(e) => set("budgetLimit", Math.max(0, Number(e.target.value) || 0))} />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="mb-1 text-xs font-medium text-muted">Ikona</p>
            <div className="flex flex-wrap gap-1">
              {TRIP_EMOJIS.map((e) => (
                <button key={e} type="button" onClick={() => set("emoji", e)} className={cx("grid size-8 place-items-center rounded-lg text-base", d.emoji === e ? "bg-brand-soft ring-2 ring-brand" : "hover:bg-chip")} aria-label={`Ikona ${e}`}>
                  {e}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1 text-xs font-medium text-muted">Okładka</p>
            <div className="flex flex-wrap gap-1.5">
              {COVER_IDS.map((c, i) => (
                <button key={c} type="button" onClick={() => set("coverGradient", c)} style={{ background: coverStyle(c) }} className={cx("size-8 rounded-lg", d.coverGradient === c && "ring-2 ring-brand ring-offset-2 ring-offset-panel")} aria-label={`Okładka ${i + 1}`} />
              ))}
            </div>
          </div>
        </div>

        {!editing && (
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-ai-soft p-3.5 text-sm">
            <input type="checkbox" className="mt-0.5 size-4" checked={autofill} onChange={(e) => setAutofill(e.target.checked)} />
            <span>
              <span className="flex items-center gap-1.5 font-semibold text-ai"><Sparkles className="size-4" /> Przygotuj start za mnie</span>
              <span className="mt-0.5 block text-xs text-ink-2">Plan z prawdziwymi miejscami (gdy znam lokalizację), lista pakowania i szacunek budżetu.</span>
            </span>
          </label>
        )}

        {error && <p className="rounded-xl bg-bad/10 px-3 py-2 text-sm text-bad">{error}</p>}
      </form>
    </Modal>
  );
}
