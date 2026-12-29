"use client";

/** Plan dnia: wszystkie dni jeden pod drugim, punkty z godzinami, miejscami i kosztami. */
import { AlertTriangle, CalendarPlus, Clock, ExternalLink, Footprints, Loader2, Map as MapIcon, MapPin, Plus, Printer, Sparkles, Trash2, Wallet } from "lucide-react";
import React, { useState } from "react";
import { AiBanner, type AiState } from "@/components/AiBanner";
import { PlaceSearch } from "@/components/PlaceSearch";
import type { AiProgress } from "@/components/trip/TripPage";
import { describeWeather } from "@/components/trip/Weather";
import { Badge, Button, Card, cx, Field, Modal } from "@/components/ui";
import { ITEM_KINDS } from "@/lib/catalog";
import { dayRouteUrl, download, fileSlug, planToIcs } from "@/lib/export";
import { formatMoney } from "@/lib/money";
import { distanceKm, formatDay, formatDuration, minToTime, timeToMin, uid } from "@/lib/util";
import type { Day, DayForecast, ItemKind, PlanItem, Trip } from "@/types/trip";

type Update = (fn: (t: Trip) => Trip) => void;

/** Link do Map Google (opinie, godziny otwarcia, dojazd) po nazwie i adresie miejsca. */
const mapsLink = (i: PlanItem, destination: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(i.place ? [i.place.name, i.place.address].filter(Boolean).join(", ") : `${i.title}, ${destination}`)}`;

const sortItems = (items: PlanItem[]) => {
  const timed = items.filter((i) => i.time).sort((a, b) => a.time.localeCompare(b.time));
  return [...timed, ...items.filter((i) => !i.time)];
};

export function PlanTab({
  trip,
  update,
  forecast,
  ai,
  progress,
  generate,
  onShowOnMap,
}: {
  trip: Trip;
  update: Update;
  forecast: DayForecast[];
  ai: AiState;
  progress: AiProgress;
  generate: (dates: string[], wishes: string) => Promise<void>;
  onShowOnMap: (date: string) => void;
}) {
  const [editing, setEditing] = useState<{ item: PlanItem; date: string; isNew: boolean } | null>(null);
  const [aiDialog, setAiDialog] = useState<{ dates: string[] | null } | null>(null);
  const weather = new Map(forecast.map((f) => [f.date, f]));
  const emptyDays = trip.days.filter((d) => !d.items.length).map((d) => d.date);
  const busy = !!progress;
  const planned = trip.days.some((d) => d.items.length);

  const addItem = (date: string) => {
    const day = trip.days.find((d) => d.date === date);
    const last = day?.items.filter((i) => i.time).at(-1);
    const lastEnd = last ? (timeToMin(last.time) ?? 0) + (last.duration || 60) : 9 * 60;
    setEditing({ date, isNew: true, item: { id: uid("item"), time: minToTime(Math.min(lastEnd, 23 * 60)), duration: 60, title: "", kind: "sight", place: null, note: "", cost: 0 } });
  };

  return (
    <div className="space-y-4">
      {ai?.configured ? (
        <Card className="flex flex-wrap items-center gap-3 border-ai/25 bg-ai-soft/60 p-4 print:hidden">
          <Sparkles className="size-5 shrink-0 text-ai" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-ink">Plan od AI</p>
            <p className="text-xs text-muted">Konkretne atrakcje i restauracje z godzinami i cenami. Każde miejsce jest sprawdzane na mapie.</p>
          </div>
          <Button variant="ai" disabled={busy} icon={<Sparkles className="size-4" />} onClick={() => setAiDialog({ dates: null })}>
            {emptyDays.length === trip.days.length ? "Ułóż cały plan" : "Ułóż plan z AI"}
          </Button>
        </Card>
      ) : (
        <div className="print:hidden"><AiBanner ai={ai} /></div>
      )}

      {planned && (
        <div className="flex flex-wrap justify-end gap-1.5 print:hidden">
          <Button
            size="sm"
            icon={<CalendarPlus className="size-3.5" />}
            title="Plik .ics do Kalendarza Google, Outlooka albo iPhone'a"
            onClick={() => download(new Blob([planToIcs(trip)], { type: "text/calendar;charset=utf-8" }), `${fileSlug(trip.title)}.ics`)}
          >
            Do kalendarza
          </Button>
          <Button size="sm" icon={<Printer className="size-3.5" />} onClick={() => window.print()}>Drukuj / PDF</Button>
        </div>
      )}

      {progress && (
        <div role="status" className="flex items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-sm text-panel print:hidden">
          <Loader2 className="size-4 shrink-0 animate-spin" />
          <span>
            AI układa {progress.dates.length > 1 ? `dni ${formatDay(progress.dates[0])} - ${formatDay(progress.dates.at(-1)!)}` : formatDay(progress.dates[0])} i sprawdza miejsca na mapie
            {progress.total > progress.dates.length ? ` (gotowe ${progress.done} z ${progress.total})` : ""}. To trwa zwykle 20-60 s.
          </span>
        </div>
      )}

      {trip.days.map((day, i) => (
        <DayCard
          key={day.date}
          n={i + 1}
          day={day}
          trip={trip}
          weather={weather.get(day.date)}
          loading={!!progress?.dates.includes(day.date)}
          aiReady={!!ai?.configured && !busy}
          onTitle={(title) => update((t) => ({ ...t, days: t.days.map((d) => (d.date === day.date ? { ...d, title } : d)) }))}
          onAdd={() => addItem(day.date)}
          onEdit={(item) => setEditing({ item, date: day.date, isNew: false })}
          onAi={() => setAiDialog({ dates: [day.date] })}
          onMap={() => onShowOnMap(day.date)}
        />
      ))}

      {editing && (
        <ItemEditor
          trip={trip}
          {...editing}
          onClose={() => setEditing(null)}
          onSave={(item, date) => {
            update((t) => ({
              ...t,
              days: t.days.map((d) => {
                const rest = d.items.filter((x) => x.id !== item.id);
                return { ...d, items: d.date === date ? sortItems([...rest, item]) : rest };
              }),
            }));
            setEditing(null);
          }}
          onDelete={(id) => {
            update((t) => ({ ...t, days: t.days.map((d) => ({ ...d, items: d.items.filter((x) => x.id !== id) })) }));
            setEditing(null);
          }}
        />
      )}
      {aiDialog && (
        <AiDialog
          trip={trip}
          single={aiDialog.dates}
          emptyDays={emptyDays}
          onClose={() => setAiDialog(null)}
          onRun={(dates, wishes) => {
            setAiDialog(null);
            void generate(dates, wishes);
          }}
        />
      )}
    </div>
  );
}

function DayCard({
  n,
  day,
  trip,
  weather,
  loading,
  aiReady,
  onTitle,
  onAdd,
  onEdit,
  onAi,
  onMap,
}: {
  n: number;
  day: Day;
  trip: Trip;
  weather?: DayForecast;
  loading: boolean;
  aiReady: boolean;
  onTitle: (t: string) => void;
  onAdd: () => void;
  onEdit: (i: PlanItem) => void;
  onAi: () => void;
  onMap: () => void;
}) {
  const cost = day.items.reduce((s, i) => s + i.cost, 0);
  const placed = day.items.filter((i) => i.place);
  const km = placed.slice(1).reduce((s, i, k) => s + distanceKm(placed[k].place!, i.place!), 0);
  const w = weather && describeWeather(weather.code);
  const route = dayRouteUrl(day);

  return (
    <Card className={cx("overflow-hidden break-inside-avoid-page", loading && "opacity-60", !day.items.length && "print:hidden")} id={`day-${day.date}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-soft font-display text-sm font-semibold text-brand-ink">{n}</span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-muted first-letter:uppercase">
            {formatDay(day.date, true)}
            {w && (
              <span className="ml-2 normal-case" title={w.label}>
                {w.emoji} {weather!.tMax}°/{weather!.tMin}°
              </span>
            )}
          </p>
          <input
            className="w-full bg-transparent font-display text-base font-semibold text-ink placeholder:text-muted/70 focus:outline-none"
            value={day.title}
            onChange={(e) => onTitle(e.target.value)}
            placeholder="Dodaj temat dnia…"
            maxLength={120}
            aria-label={`Temat dnia ${n}`}
          />
        </div>
        <div className="flex flex-wrap gap-1 print:hidden">
          {placed.length > 0 && <Button size="sm" variant="ghost" icon={<MapIcon className="size-3.5" />} onClick={onMap}>Mapa</Button>}
          {route && (
            <a
              href={route}
              target="_blank"
              rel="noopener noreferrer"
              title="Trasa pieszo przez punkty tego dnia w Mapach Google (nawigacja w telefonie)"
              className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-muted transition-colors hover:bg-chip hover:text-ink"
            >
              <Footprints className="size-3.5" /> Trasa
            </a>
          )}
          {aiReady && <Button size="sm" variant="ghost" icon={<Sparkles className="size-3.5 text-ai" />} onClick={onAi}>{day.items.length ? "Ułóż od nowa" : "Ułóż z AI"}</Button>}
          <Button size="sm" icon={<Plus className="size-3.5" />} onClick={onAdd}>Dodaj</Button>
        </div>
      </div>

      {loading && !day.items.length ? (
        <div className="flex items-center gap-2 px-4 py-6 text-sm text-muted"><Loader2 className="size-4 animate-spin" /> Układam plan tego dnia…</div>
      ) : !day.items.length ? (
        <p className="px-4 py-6 text-sm text-muted">Pusty dzień. {aiReady ? "Ułóż go z AI albo dodaj punkty ręcznie." : "Dodaj punkty ręcznie."}</p>
      ) : (
        <ol className="divide-y divide-line">
          {day.items.map((item, k) => {
            const next = day.items[k + 1];
            const end = item.time ? (timeToMin(item.time) ?? 0) + item.duration : null;
            const overlap = end !== null && next?.time && (timeToMin(next.time) ?? 0) < end;
            return (
              <li key={item.id}>
                <ItemRow item={item} trip={trip} onClick={() => onEdit(item)} />
                {overlap && (
                  <p className="mx-4 mb-2 -mt-1 flex items-center gap-1 text-[11px] text-warn">
                    <AlertTriangle className="size-3" /> Kończy się o {minToTime(end!)}, a następny punkt zaczyna o {next.time}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {day.items.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line bg-sunken px-4 py-2 text-xs text-muted">
          <span>{day.items.length} pkt</span>
          {cost > 0 && <span className="inline-flex items-center gap-1"><Wallet className="size-3" /> ok. {formatMoney(cost, trip.currency)}</span>}
          {km > 0.2 && <span className="inline-flex items-center gap-1"><MapPin className="size-3" /> ok. {km.toFixed(1)} km między punktami (w linii prostej)</span>}
        </div>
      )}
    </Card>
  );
}

function ItemRow({ item, trip, onClick }: { item: PlanItem; trip: Trip; onClick: () => void }) {
  const k = ITEM_KINDS[item.kind];
  return (
    <div className="group flex gap-3 px-4 py-3">
      <div className="w-16 shrink-0 pt-0.5 text-right">
        <p className="text-sm font-semibold tabular-nums">{item.time || "-"}</p>
        {item.duration > 0 && <p className="text-[11px] text-muted">{formatDuration(item.duration)}</p>}
      </div>
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full text-base" style={{ background: `${k.color}1f` }} title={k.label}>
        {k.emoji}
      </span>
      <button type="button" onClick={onClick} className="min-w-0 flex-1 text-left">
        <p className="font-medium text-ink group-hover:underline">{item.title}</p>
        {item.place && (
          <p className="mt-0.5 truncate text-xs text-muted">
            <MapPin className="mr-0.5 inline size-3" />
            {item.place.name}
            {item.place.address && item.place.address !== item.place.name ? ` · ${item.place.address}` : ""}
          </p>
        )}
        {item.note && <p className="mt-1 whitespace-pre-line text-sm text-ink-2">{item.note}</p>}
        {item.unverified && (
          <Badge tone="warn" className="mt-1.5">
            <AlertTriangle className="size-3" /> Nie znaleziono na mapie: sprawdź, czy miejsce istnieje
          </Badge>
        )}
      </button>
      <div className="flex shrink-0 flex-col items-end gap-1">
        {item.cost > 0 && <span className="text-sm font-medium tabular-nums">{formatMoney(item.cost, trip.currency)}</span>}
        <a
          href={mapsLink(item, trip.destination)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-0.5 text-[11px] text-muted hover:text-ink print:hidden"
          title="Otwórz w Mapach Google (opinie, godziny otwarcia, dojazd)"
        >
          Mapy <ExternalLink className="size-3" />
        </a>
      </div>
    </div>
  );
}

function ItemEditor({
  trip,
  item: initial,
  date: initialDate,
  isNew,
  onSave,
  onDelete,
  onClose,
}: {
  trip: Trip;
  item: PlanItem;
  date: string;
  isNew: boolean;
  onSave: (i: PlanItem, date: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  const [item, setItem] = useState(initial);
  const [date, setDate] = useState(initialDate);
  const [query, setQuery] = useState("");
  const set = <K extends keyof PlanItem>(k: K, v: PlanItem[K]) => setItem((x) => ({ ...x, [k]: v }));
  const near = trip.lat !== null && trip.lng !== null ? { lat: trip.lat, lng: trip.lng } : null;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const title = item.title.trim() || item.place?.name || "";
    if (!title) return;
    onSave({ ...item, title }, date);
  }

  return (
    <Modal
      title={isNew ? "Nowy punkt planu" : "Edytuj punkt"}
      onClose={onClose}
      footer={
        <>
          {!isNew && (
            <Button variant="danger" className="mr-auto" icon={<Trash2 className="size-4" />} onClick={() => onDelete(item.id)}>
              Usuń
            </Button>
          )}
          <Button onClick={onClose}>Anuluj</Button>
          <Button type="submit" form="item-form" variant="primary">Zapisz</Button>
        </>
      }
    >
      <form id="item-form" onSubmit={submit} className="space-y-3">
        <Field label="Miejsce" group={!!item.place} hint={item.unverified && !item.place ? "AI podało to miejsce, ale nie znaleziono go na mapie. Wyszukaj je tutaj, żeby dodać pinezkę." : undefined}>
          {item.place ? (
            <div className="flex items-center gap-2 rounded-xl border border-line bg-sunken px-3 py-2 text-sm">
              <MapPin className="size-4 shrink-0 text-brand" />
              <span className="min-w-0 flex-1 truncate">
                <span className="font-medium">{item.place.name}</span>
                {item.place.address && <span className="text-muted"> · {item.place.address}</span>}
              </span>
              <button type="button" className="text-xs text-muted hover:text-ink" onClick={() => set("place", null)}>Zmień</button>
            </div>
          ) : (
            <PlaceSearch
              value={query}
              onChange={setQuery}
              near={near}
              placeholder="np. Muzeum Narodowe, Time Out Market"
              onPick={(p) => {
                setItem((x) => ({ ...x, place: { name: p.name, address: p.address, lat: p.lat, lng: p.lng }, title: x.title || p.name, unverified: undefined }));
                setQuery("");
              }}
            />
          )}
        </Field>
        <Field label="Co robicie?">
          <input className="field" value={item.title} onChange={(e) => set("title", e.target.value)} placeholder="np. Zwiedzanie zamku" maxLength={120} required={!item.place} />
        </Field>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="Dzień" className="col-span-2">
            <select className="field" value={date} onChange={(e) => setDate(e.target.value)}>
              {trip.days.map((d, i) => (
                <option key={d.date} value={d.date}>Dzień {i + 1}: {formatDay(d.date)}</option>
              ))}
            </select>
          </Field>
          <Field label="Godzina">
            <input className="field" type="time" value={item.time} onChange={(e) => set("time", e.target.value)} />
          </Field>
          <Field label="Czas (min)">
            <input className="field" type="number" min={0} max={720} value={item.duration || ""} onChange={(e) => set("duration", Math.max(0, Math.min(720, Number(e.target.value) || 0)))} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Rodzaj">
            <select className="field" value={item.kind} onChange={(e) => set("kind", e.target.value as ItemKind)}>
              {(Object.keys(ITEM_KINDS) as ItemKind[]).map((k) => (
                <option key={k} value={k}>{ITEM_KINDS[k].emoji} {ITEM_KINDS[k].label}</option>
              ))}
            </select>
          </Field>
          <Field label={`Koszt dla ${trip.travelers} os. (${trip.currency})`}>
            <input className="field" type="number" min={0} step="any" value={item.cost || ""} onChange={(e) => set("cost", Math.max(0, Number(e.target.value) || 0))} placeholder="0" />
          </Field>
        </div>
        <Field label="Notatka">
          <textarea className="field min-h-20" value={item.note} onChange={(e) => set("note", e.target.value)} maxLength={4000} placeholder="Bilety, rezerwacja, co zamówić…" />
        </Field>
      </form>
    </Modal>
  );
}

function AiDialog({
  trip,
  single,
  emptyDays,
  onRun,
  onClose,
}: {
  trip: Trip;
  single: string[] | null;
  emptyDays: string[];
  onRun: (dates: string[], wishes: string) => void;
  onClose: () => void;
}) {
  const all = trip.days.map((d) => d.date);
  const filled = trip.days.filter((d) => d.items.length).length;
  const [scope, setScope] = useState<"all" | "empty">(emptyDays.length && filled ? "empty" : "all");
  const [wishes, setWishes] = useState("");
  const dates = single ?? (scope === "all" ? all : emptyDays);
  const replaces = trip.days.filter((d) => dates.includes(d.date) && d.items.length).length;

  return (
    <Modal
      title={single ? `Ułóż ${formatDay(single[0])} z AI` : "Ułóż plan z AI"}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Anuluj</Button>
          <Button variant="ai" disabled={!dates.length} icon={<Sparkles className="size-4" />} onClick={() => onRun(dates, wishes.trim())}>
            Ułóż {dates.length > 1 ? `${dates.length} dni` : "dzień"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {!single && filled > 0 && (
          <div className="space-y-2">
            {[
              { v: "empty" as const, label: `Tylko puste dni (${emptyDays.length})`, hint: "Zaplanowane dni zostają bez zmian", disabled: !emptyDays.length },
              { v: "all" as const, label: `Wszystkie dni (${all.length})`, hint: "Obecny plan zostanie zastąpiony", disabled: false },
            ].map((o) => (
              <label key={o.v} className={cx("flex cursor-pointer items-start gap-2 rounded-xl border p-3", scope === o.v ? "border-ai bg-ai-soft" : "border-line", o.disabled && "cursor-not-allowed opacity-50")}>
                <input type="radio" name="scope" className="mt-1" checked={scope === o.v} disabled={o.disabled} onChange={() => setScope(o.v)} />
                <span>
                  <span className="block text-sm font-medium">{o.label}</span>
                  <span className="block text-xs text-muted">{o.hint}</span>
                </span>
              </label>
            ))}
          </div>
        )}
        <Field label="Życzenia (opcjonalnie)" hint="np. „więcej muzeów, bez wczesnego wstawania”, „pierwszego dnia start o 14:00”, „kolacja z widokiem”">
          <textarea className="field min-h-20" value={wishes} onChange={(e) => setWishes(e.target.value)} maxLength={500} />
        </Field>
        <p className="flex items-start gap-2 text-xs text-muted">
          <Clock className="mt-0.5 size-3.5 shrink-0" />
          <span>
            AI weźmie pod uwagę tempo ({trip.pace === "relaxed" ? "spokojne" : trip.pace === "intense" ? "intensywne" : "normalne"}), zainteresowania i notatki z ustawień podróży.
            {replaces > 0 && <strong className="text-warn"> Zastąpi plan {replaces === 1 ? "1 dnia" : `${replaces} dni`}.</strong>}
          </span>
        </p>
      </div>
    </Modal>
  );
}
