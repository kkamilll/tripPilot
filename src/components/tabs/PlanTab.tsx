"use client";

import { AlertTriangle, BedDouble, Check, CircleCheck, Footprints, Lock, MapPin, Pencil, Plus, Route, Sparkles, TrainFront, Trash2, Unlock, Wand2, X } from "lucide-react";
import React, { useState } from "react";
import { PlaceSearch } from "@/components/PlaceSearch";
import { Button, Card, cx, Empty, Field, IconButton } from "@/components/ui";
import { RichText } from "@/components/ui/RichText";
import { useAsync } from "@/hooks/useAsync";
import type { TripUpdater } from "@/hooks/useTrips";
import type { Place } from "@/lib/api/geocode";
import { ACTIVITY_CATEGORIES, dayColor } from "@/lib/catalog";
import { formatMoney } from "@/lib/money";
import { analyzeDay, arrangeDays, arrangeTrip, durationOf, DEFAULT_DURATION, fmtDuration, fmtTime, hasPin, routedLegs, type Leg } from "@/lib/planner/smartDay";
import { dayLabel, distanceKm, points, sortByTime, timeToMin, tripDays, uid } from "@/lib/util";
import type { ActivityCategory, ItineraryItem, Trip } from "@/types/trip";

export function PlanTab({ trip, update, ask }: { trip: Trip; update: TripUpdater; ask: (p: string) => void }) {
  const days = tripDays(trip);
  const [day, setDay] = useState(1);
  const [editing, setEditing] = useState<ItineraryItem | "new" | null>(null);
  const current = Math.min(day, days);
  const items = sortByTime(trip.itinerary.filter((i) => i.day === current));
  const dayCost = items.reduce((s, i) => s + i.estimatedCost, 0);
  const auto = trip.autoArrange !== false;
  // Prawdziwe czasy przejść pieszo (OSM) dla kolejnych punktów z pinezką; do tego czasu szacunek.
  const pinned = items.filter(hasPin);
  const legsKey = pinned.length > 1 ? pinned.map((i) => `${i.lat!.toFixed(5)},${i.lng!.toFixed(5)}`).join(";") : null;
  const routed = useAsync(legsKey, () => routedLegs(pinned.map((i) => ({ lat: i.lat!, lng: i.lng! }))));
  const insight = analyzeDay(trip, current, routed.data);

  const patchItem = (id: string, fn: (i: ItineraryItem) => ItineraryItem) =>
    update((t) => ({ ...t, itinerary: t.itinerary.map((i) => (i.id === id ? fn(i) : i)) }));

  function save(item: ItineraryItem) {
    update((t) => {
      const before = t.itinerary.find((i) => i.id === item.id);
      const next = { ...t, itinerary: before ? t.itinerary.map((i) => (i.id === item.id ? item : i)) : [...t.itinerary, item] };
      return arrangeDays(next, new Set([item.day, ...(before ? [before.day] : [])]));
    });
    setDay(item.day);
    setEditing(null);
  }

  return (
    <div className="space-y-4">
      <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {Array.from({ length: days }, (_, i) => i + 1).map((d) => {
          const n = trip.itinerary.filter((i) => i.day === d).length;
          const active = d === current;
          return (
            <button
              key={d}
              type="button"
              onClick={() => {
                setDay(d);
                setEditing(null);
              }}
              className={cx("min-w-[5.5rem] shrink-0 rounded-xl border px-3 py-2 text-left transition-colors", active ? "border-transparent bg-ink text-panel" : "border-line bg-panel hover:border-line-strong")}
            >
              <span className="flex items-center gap-1.5 text-xs font-semibold">
                <span className="size-2 rounded-full" style={{ background: dayColor(d) }} /> Dzień {d}
              </span>
              <span className={cx("block text-[11px]", active ? "opacity-70" : "text-muted")}>
                {trip.startDate ? dayLabel(trip.startDate, d) : n ? points(n) : "pusty"}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="font-display text-xl font-semibold first-letter:uppercase">{trip.startDate ? dayLabel(trip.startDate, current, true) : `Dzień ${current}`}</h3>
          <p className="text-xs text-muted">
            {points(items.length)}
            {dayCost > 0 && ` · ~${formatMoney(dayCost, trip.currency)}`}
            {insight.endsAt !== undefined && items.length > 0 && ` · ${items[0].time}–${fmtTime(insight.endsAt)}`}
            {insight.walkKm > 0.2 && ` · 🚶 ~${insight.walkKm.toFixed(1)} km`}
          </p>
          <label className="mt-1.5 inline-flex cursor-pointer items-center gap-2 text-xs text-ink-2" title="Po dodaniu, przeniesieniu lub usunięciu punktu dzień sam ustawia kolejność trasy i godziny. Punkty z kłódką się nie ruszają.">
            <input type="checkbox" checked={auto} onChange={(e) => update((t) => ({ ...t, autoArrange: e.target.checked }))} />
            Dostosowuj dzień automatycznie
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          {days > 1 && trip.itinerary.filter((i) => hasPin(i) && !i.fixedTime).length > 2 && (
            <Button
              variant="secondary"
              icon={<Route className="size-4 text-brand" />}
              title="Miejsca blisko siebie trafią na ten sam dzień, a każdy dzień dostanie najkrótszą trasę. Punkty z kłódką i bez pinezki zostają."
              onClick={() => {
                if (window.confirm("Przestawić punkty między dniami tak, żeby miejsca blisko siebie były tego samego dnia? Punkty ze stałą godziną zostaną na miejscu.")) update(arrangeTrip);
              }}
            >
              Ułóż całą podróż
            </Button>
          )}
          {items.length > 1 && (
            <Button variant="secondary" icon={<Wand2 className="size-4 text-brand" />} onClick={() => update((t) => arrangeDays(t, [current], true))} title="Najkrótsza trasa i godziny wg czasu pobytu i dojścia">
              Ułóż trasę
            </Button>
          )}
          <Button variant="secondary" icon={<Sparkles className="size-4 text-ai" />} onClick={() => ask(`Zaplanuj dzień ${current}`)}>
            Zaproponuj
          </Button>
          <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setEditing("new")}>
            Dodaj punkt
          </Button>
        </div>
      </div>

      {editing && (
        <ItemForm key={editing === "new" ? `new-${current}` : editing.id} trip={trip} initial={editing === "new" ? undefined : editing} day={current} onCancel={() => setEditing(null)} onSave={save} />
      )}

      {insight.warnings.length > 0 && (
        <div className="space-y-1 rounded-xl border border-warn/30 bg-warn/5 px-3 py-2 text-xs text-warn">
          {insight.warnings.map((w) => <p key={w} className="flex items-center gap-1.5"><AlertTriangle className="size-3.5 shrink-0" /> {w}</p>)}
        </div>
      )}

      {items.length === 0 && !editing ? (
        <Empty icon={<MapPin className="size-5" />} title="Ten dzień jest pusty" action={<Button variant="ai" icon={<Sparkles className="size-4" />} onClick={() => ask(`Zaplanuj dzień ${current}`)}>Zaplanuj z asystentem</Button>}>
          Dodaj własny punkt albo poproś asystenta o propozycje z pinezkami na mapie.
        </Empty>
      ) : (
        <ol className="relative space-y-2 before:absolute before:bottom-3 before:left-[3.15rem] before:top-3 before:w-px before:bg-line">
          {trip.base && insight.fromBase && (
            <LegRow leg={insight.fromBase} from={trip.base} to={items.find(hasPin)!} label={`z noclegu: ${trip.base.name}`} />
          )}
          {items.map((i, k) => {
            const cat = ACTIVITY_CATEGORIES[i.category];
            const info = insight.items.get(i.id);
            const next = items[k + 1];
            return (
              <React.Fragment key={i.id}>
              <li className="relative flex gap-3">
                <span className="w-10 shrink-0 pt-3.5 text-right text-xs font-semibold tabular-nums text-ink-2">
                  {i.time}
                  <span className="block text-[10px] font-normal text-muted">{fmtTime(timeToMin(i.time) + durationOf(i))}</span>
                </span>
                <span className="relative z-10 mt-3.5 size-3 shrink-0 rounded-full border-2 border-panel" style={{ background: cat.color }} />
                <Card className={cx("min-w-0 flex-1 p-3 transition-opacity", i.done && "opacity-60")}>
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className={cx("font-medium text-ink", i.done && "line-through")}>
                        <span className="mr-1.5" aria-hidden>{cat.emoji}</span>
                        {i.title}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
                        <span>{cat.label}</span>
                        {i.location && i.location !== i.title && <span>· {i.location}</span>}
                        {i.lat !== undefined ? <span className="inline-flex items-center gap-0.5 text-brand-ink"><MapPin className="size-3" /> na mapie</span> : null}
                        {i.estimatedCost > 0 && <span>· ~{formatMoney(i.estimatedCost, trip.currency)}</span>}
                        <span>· {fmtDuration(durationOf(i))}</span>
                        {i.fixedTime && <span className="inline-flex items-center gap-0.5 text-ink-2"><Lock className="size-3" /> stała godzina</span>}
                      </p>
                      {info?.warnings.map((w) => (
                        <p key={w} className="mt-1 flex items-start gap-1 text-xs text-warn"><AlertTriangle className="mt-0.5 size-3 shrink-0" /> {w}</p>
                      ))}
                      {i.notes && <RichText text={i.notes} className="mt-1.5 text-xs leading-relaxed text-ink-2" />}
                    </div>
                    <div className="flex shrink-0 items-center">
                      <IconButton label={i.done ? "Oznacz jako niezrobione" : "Oznacz jako zrobione"} onClick={() => patchItem(i.id, (x) => ({ ...x, done: !x.done }))} className={i.done ? "text-ok" : ""}>
                        <CircleCheck className="size-4" />
                      </IconButton>
                      <IconButton label={i.fixedTime ? "Odepnij godzinę (może się przesuwać)" : "Przypnij godzinę (rezerwacja)"} onClick={() => patchItem(i.id, (x) => ({ ...x, fixedTime: !x.fixedTime || undefined }))} className={i.fixedTime ? "text-brand" : ""}>
                        {i.fixedTime ? <Lock className="size-4" /> : <Unlock className="size-4" />}
                      </IconButton>
                      <IconButton label="Edytuj" onClick={() => setEditing(i)}>
                        <Pencil className="size-4" />
                      </IconButton>
                      <IconButton label="Usuń" className="hover:text-bad" onClick={() => update((t) => arrangeDays({ ...t, itinerary: t.itinerary.filter((x) => x.id !== i.id) }, [i.day]))}>
                        <Trash2 className="size-4" />
                      </IconButton>
                    </div>
                  </div>
                </Card>
              </li>
              {info?.leg && next && <LegRow leg={info.leg} from={i} to={next} />}
              </React.Fragment>
            );
          })}
          {trip.base && insight.toBase && (
            <LegRow leg={insight.toBase} from={[...items].reverse().find(hasPin)!} to={trip.base} label="powrót na nocleg" />
          )}
        </ol>
      )}
    </div>
  );
}

/** Przejście między punktami: czas pieszo albo komunikacją, z linkiem do nawigacji. */
type At = { lat?: number; lng?: number };

function LegRow({ leg, from, to, label }: { leg: Leg; from: At; to: At; label?: string }) {
  const walk = leg.mode === "walk";
  const href = `https://www.google.com/maps/dir/?api=1&origin=${from.lat},${from.lng}&destination=${to.lat},${to.lng}&travelmode=${walk ? "walking" : "transit"}`;
  return (
    <li className="relative flex gap-3" aria-label="Przejście do następnego punktu">
      <span className="w-10 shrink-0" />
      <span className="w-3 shrink-0" />
      <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-chip px-2.5 py-1 text-[11px] font-medium text-ink-2 hover:text-ink" title={leg.routed ? "Czas z trasy pieszej (OpenStreetMap)" : "Szacunek z odległości"}>
        {walk ? <Footprints className="size-3" /> : <TrainFront className="size-3" />}
        {walk ? `${leg.minutes} min pieszo` : `~${fmtDuration(leg.minutes)} komunikacją`} · {leg.km < 1 ? `${Math.round(leg.km * 1000)} m` : `${leg.km.toFixed(1)} km`}
        {!walk && <span className="text-muted">(pieszo ~{fmtDuration(Math.round((leg.km / 4.8) * 60))})</span>}
        {label && <span className="inline-flex items-center gap-1 text-muted"><BedDouble className="size-3" /> {label}</span>}
      </a>
    </li>
  );
}

function ItemForm({ trip, initial, day, onSave, onCancel }: { trip: Trip; initial?: ItineraryItem; day: number; onSave: (i: ItineraryItem) => void; onCancel: () => void }) {
  const days = tripDays(trip);
  const [f, setF] = useState(() => ({
    title: initial?.title ?? "",
    time: initial?.time ?? "10:00",
    day: initial?.day ?? day,
    category: initial?.category ?? ("sightseeing" as ActivityCategory),
    cost: initial?.estimatedCost ? String(initial.estimatedCost) : "",
    notes: initial?.notes ?? "",
    location: initial?.location ?? "",
    pin: initial?.lat !== undefined && initial?.lng !== undefined ? { lat: initial.lat, lng: initial.lng } : null,
    duration: initial ? durationOf(initial) : DEFAULT_DURATION.sightseeing,
    durationTouched: initial?.duration !== undefined,
    fixed: initial?.fixedTime ?? false,
  }));
  const [warn, setWarn] = useState<string | null>(null);
  const near = trip.locationVerified ? { lat: trip.centerLat, lng: trip.centerLng } : undefined;

  function pick(p: Place) {
    setF((s) => ({ ...s, pin: { lat: p.lat, lng: p.lng }, location: p.label.split(",").slice(0, 2).join(",").trim(), title: s.title || p.name }));
    setWarn(near && distanceKm(near, p) > 60 ? `To miejsce jest ${Math.round(distanceKm(near, p))} km od celu podróży. Na pewno to?` : null);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.title.trim()) return;
    onSave({
      id: initial?.id ?? uid("it"),
      day: f.day,
      time: /^\d{2}:\d{2}$/.test(f.time) ? f.time : "12:00",
      title: f.title.trim().slice(0, 300),
      location: f.location.trim().slice(0, 300),
      ...(f.pin ?? {}),
      category: f.category,
      estimatedCost: Math.max(0, Number(f.cost.replace(",", ".")) || 0),
      notes: f.notes.trim().slice(0, 4000),
      done: initial?.done ?? false,
      ...(f.durationTouched ? { duration: f.duration } : {}),
      ...(f.fixed ? { fixedTime: true } : {}),
      ...(initial?.openingHours ? { openingHours: initial.openingHours } : {}),
    });
  }

  return (
    <Card className="anim-rise p-4">
      <form onSubmit={submit} className="space-y-3">
        <div className="flex items-center justify-between">
          <p className="font-display font-semibold">{initial ? "Edytuj punkt" : "Nowy punkt"}</p>
          <IconButton label="Anuluj" onClick={onCancel}><X className="size-4" /></IconButton>
        </div>
        <Field label="Miejsce (wyszukaj, żeby przypiąć na mapie)" hint={f.pin ? <span className="text-ok">📍 {f.location || "przypięte"}</span> : undefined}>
          <PlaceSearch near={near} onPick={pick} initial={initial?.location ?? ""} placeholder="np. Koloseum, kawiarnia przy rynku" />
        </Field>
        {warn && <p className="text-xs text-warn">{warn}</p>}
        <div className="grid gap-3 sm:grid-cols-[1fr_110px_110px]">
          <Field label="Nazwa">
            <input className="field" required value={f.title} maxLength={300} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Co robisz?" />
          </Field>
          <Field label="Godzina">
            {/* Ręcznie wpisana godzina = zwykle rezerwacja: przypinamy ją, żeby układanie jej nie zmieniło. */}
            <input type="time" className="field" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value, fixed: true })} />
          </Field>
          <Field label="Dzień">
            <select className="field" value={f.day} onChange={(e) => setF({ ...f, day: Number(e.target.value) })}>
              {Array.from({ length: days }, (_, i) => <option key={i} value={i + 1}>Dzień {i + 1}</option>)}
            </select>
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-[1fr_150px]">
          <Field label="Kategoria">
            <select className="field" value={f.category} onChange={(e) => { const c = e.target.value as ActivityCategory; setF({ ...f, category: c, duration: f.durationTouched ? f.duration : DEFAULT_DURATION[c] }); }}>
              {Object.entries(ACTIVITY_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v.emoji} {v.label}</option>)}
            </select>
          </Field>
          <Field label={`Koszt (${trip.currency})`}>
            <input inputMode="decimal" className="field" value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} placeholder="0" />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-[150px_1fr] sm:items-end">
          <Field label="Czas pobytu">
            <select className="field" value={f.duration} onChange={(e) => setF({ ...f, duration: Number(e.target.value), durationTouched: true })}>
              {[...new Set([15, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 480, f.duration])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{fmtDuration(m)}</option>)}
            </select>
          </Field>
          <label className="flex items-center gap-2 pb-2 text-xs text-ink-2">
            <input type="checkbox" checked={f.fixed} onChange={(e) => setF({ ...f, fixed: e.target.checked })} />
            <Lock className="size-3.5" /> Stała godzina (rezerwacja, bilet) — nie przesuwaj przy układaniu
          </label>
        </div>
        <Field label="Notatka">
          <textarea className="field min-h-16" value={f.notes} maxLength={4000} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Bilety, wskazówki, linki…" />
        </Field>
        <div className="flex justify-end gap-2">
          {f.pin && <Button variant="ghost" size="sm" onClick={() => setF({ ...f, pin: null })}>Odepnij z mapy</Button>}
          <Button variant="primary" type="submit" icon={<Check className="size-4" />}>{initial ? "Zapisz" : "Dodaj"}</Button>
        </div>
      </form>
    </Card>
  );
}
