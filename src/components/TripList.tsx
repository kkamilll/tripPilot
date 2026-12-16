"use client";

import { CalendarDays, Compass, Download, MapPin, Plus, Trash2, Upload, Users } from "lucide-react";
import React, { useRef } from "react";
import { Badge, Button, Progress } from "@/components/ui";
import { coverStyle, STATUSES } from "@/lib/catalog";
import { formatMoney, totalSpent } from "@/lib/money";
import { wipeAllData } from "@/lib/storage";
import { daysUntil, daysWord, formatRange, points, tripDays, tripStatus } from "@/lib/util";
import type { Trip, TripStatus } from "@/types/trip";

const ORDER: Record<TripStatus, number> = { ongoing: 0, upcoming: 1, planning: 2, completed: 3 };

export function TripList({
  trips,
  onOpen,
  onNew,
  onExport,
  onImport,
}: {
  trips: Trip[];
  onOpen: (id: string) => void;
  onNew: () => void;
  onExport: () => void;
  onImport: (file: File) => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const sorted = [...trips].sort(
    (a, b) => ORDER[tripStatus(a)] - ORDER[tripStatus(b)] || (a.startDate || "9").localeCompare(b.startDate || "9")
  );
  const next = sorted.find((t) => tripStatus(t) === "upcoming" || tripStatus(t) === "ongoing");
  const nextIn = next ? daysUntil(next.startDate) : null;

  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
      <header className="flex items-center justify-between gap-3 py-5">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl bg-brand text-on-brand"><Compass className="size-5" /></span>
          <span className="font-display text-xl font-semibold">TripPilot</span>
        </div>
        <div className="flex items-center gap-1.5">
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) onImport(f);
            }}
          />
          <Button variant="ghost" size="sm" icon={<Upload className="size-4" />} onClick={() => file.current?.click()}>
            <span className="hidden sm:inline">Import</span>
          </Button>
          {trips.length > 0 && (
            <Button variant="ghost" size="sm" icon={<Download className="size-4" />} onClick={onExport}>
              <span className="hidden sm:inline">Kopia zapasowa</span>
            </Button>
          )}
          {trips.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              icon={<Trash2 className="size-4" />}
              className="hover:text-bad"
              title="Usuwa wszystkie podróże z bazy danych oraz ustawienia, klucze API i zapamiętane dane miejsc z przeglądarki"
              onClick={async () => {
                if (!window.confirm(`Usunąć WSZYSTKIE dane TripPilot (${trips.length} ${trips.length === 1 ? "podróż" : "podróży"} z bazy danych, ustawienia i klucze API z przeglądarki)?\n\nTego nie da się cofnąć. Jeśli chcesz je zachować, najpierw kliknij „Kopia zapasowa”.`)) return;
                try {
                  await wipeAllData();
                  window.location.replace("/");
                } catch (e) {
                  window.alert(e instanceof Error ? e.message : "Nie udało się usunąć danych");
                }
              }}
            >
              <span className="hidden sm:inline">Usuń wszystko</span>
            </Button>
          )}
          <Button variant="primary" icon={<Plus className="size-4" />} onClick={onNew}>Nowa podróż</Button>
        </div>
      </header>

      {trips.length === 0 ? (
        <section className="mt-8 grid items-center gap-10 rounded-3xl border border-line bg-panel p-8 sm:p-12 lg:grid-cols-[1.2fr_1fr]">
          <div>
            <h1 className="font-display text-4xl font-semibold leading-tight sm:text-5xl">Zaplanuj wyjazd w kilka minut.</h1>
            <p className="mt-4 max-w-md text-base text-muted">
              Plan dnia z prawdziwymi miejscami na mapie, budżet w każdej walucie, lista pakowania i rezerwacje w jednym miejscu. Asystent uzupełnia to, czego brakuje.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <Button variant="primary" icon={<Plus className="size-4" />} onClick={onNew}>Utwórz pierwszą podróż</Button>
              <Button variant="secondary" icon={<Upload className="size-4" />} onClick={() => file.current?.click()}>Wczytaj kopię</Button>
            </div>
            <p className="mt-6 text-xs text-muted">Dane zapisują się w lokalnej bazie danych na tym komputerze. Bez konta, bez reklam.</p>
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            {[
              ["🗓️", "Plan dnia", "godziny, koszty, pinezki"],
              ["🗺️", "Mapa", "trasa każdego dnia"],
              ["💶", "Budżet", "kursy NBP na żywo"],
              ["🎒", "Pakowanie", "lista pod pogodę"],
              ["🌦️", "Pogoda", "prognoza na wyjazd"],
              ["✨", "Asystent", "offline lub z AI"],
            ].map(([e, t, d]) => (
              <div key={t} className="rounded-2xl bg-sunken p-3.5">
                <div className="text-xl">{e}</div>
                <p className="mt-1 font-semibold text-ink">{t}</p>
                <p className="text-xs text-muted">{d}</p>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <>
          <div className="mb-6 mt-4">
            <h1 className="font-display text-3xl font-semibold">Twoje podróże</h1>
            <p className="mt-1 text-sm text-muted">
              {next && nextIn !== null
                ? nextIn > 0
                  ? `Najbliższy wyjazd: ${next.destination}, za ${daysWord(nextIn)}.`
                  : `Teraz: ${next.destination}. Udanej podróży!`
                : `${trips.length} ${trips.length === 1 ? "podróż" : "podróże"} w planach.`}
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {sorted.map((t) => (
              <TripCard key={t.id} trip={t} onOpen={() => onOpen(t.id)} />
            ))}
            <button type="button" onClick={onNew} className="flex min-h-[220px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line-strong text-muted transition-colors hover:border-brand hover:text-brand-ink">
              <Plus className="size-6" />
              <span className="text-sm font-medium">Nowa podróż</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function TripCard({ trip, onOpen }: { trip: Trip; onOpen: () => void }) {
  const status = tripStatus(trip);
  const s = STATUSES[status];
  const spent = totalSpent(trip);
  const pct = trip.budgetLimit > 0 ? (spent / trip.budgetLimit) * 100 : 0;
  const until = daysUntil(trip.startDate);
  return (
    <button type="button" onClick={onOpen} className="group overflow-hidden rounded-2xl border border-line bg-panel text-left transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className="relative h-28 p-4 text-white" style={{ background: coverStyle(trip.coverGradient) }}>
        <span aria-hidden className="absolute -bottom-4 right-2 text-7xl opacity-25 transition-transform group-hover:scale-110">{trip.emoji}</span>
        <Badge className="bg-white/20 text-white">
          {status === "upcoming" && until !== null ? `za ${daysWord(until)}` : s.label}
        </Badge>
        <p className="mt-3 truncate font-display text-xl font-semibold">{trip.emoji} {trip.title}</p>
      </div>
      <div className="space-y-3 p-4">
        <div className="space-y-1 text-xs text-muted">
          <p className="flex items-center gap-1.5 truncate"><MapPin className="size-3.5 shrink-0" /> {trip.destination}{trip.country !== "Świat" ? `, ${trip.country}` : ""}</p>
          <p className="flex items-center gap-1.5"><CalendarDays className="size-3.5 shrink-0" /> {formatRange(trip.startDate, trip.endDate)} · {daysWord(tripDays(trip))}</p>
          <p className="flex items-center gap-1.5"><Users className="size-3.5 shrink-0" /> {trip.travelers} os. · {points(trip.itinerary.length)}</p>
        </div>
        <div>
          <div className="mb-1 flex justify-between text-xs">
            <span className="font-medium text-ink-2">{formatMoney(spent, trip.currency)}</span>
            <span className="text-muted">{trip.budgetLimit > 0 ? `z ${formatMoney(trip.budgetLimit, trip.currency)}` : "bez limitu"}</span>
          </div>
          <Progress value={pct} tone={pct > 100 ? "bad" : pct > 85 ? "warn" : "brand"} />
        </div>
      </div>
    </button>
  );
}
