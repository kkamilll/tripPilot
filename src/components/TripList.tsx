"use client";

import { BookHeart, CalendarDays, Compass, Download, LogOut, MapPin, Plus, Search, Share2, Star, TrainFront, Trash2, Upload, Users } from "lucide-react";
import Link from "next/link";
import React, { useRef, useState } from "react";
import { Badge, Button, Progress, Segmented } from "@/components/ui";
import { coverStyle, STATUSES } from "@/lib/catalog";
import { formatMoney, totalSpent } from "@/lib/money";
import { wipeAllData } from "@/lib/storage";
import { daysUntil, daysWord, formatRange, memoriesWord, points, tripDays, tripStatus } from "@/lib/util";
import type { Trip, TripMeta, TripStatus, User } from "@/types/trip";

type Filter = "all" | "owned" | "shared";

/** Średnia ocena z dziennika (0 = brak wpisów). */
export const diaryRating = (t: Trip) => (t.diary.length ? t.diary.reduce((s, e) => s + e.rating, 0) / t.diary.length : 0);

const ORDER: Record<TripStatus, number> = { ongoing: 0, upcoming: 1, planning: 2, completed: 3 };

export function TripList({
  trips,
  metaOf,
  user,
  onOpen,
  onNew,
  onExport,
  onImport,
  onLogout,
}: {
  trips: Trip[];
  metaOf: (id: string) => TripMeta;
  user: User;
  onOpen: (id: string) => void;
  onNew: () => void;
  onExport: () => void;
  onImport: (file: File) => void;
  onLogout: () => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const sharedCount = trips.filter((t) => metaOf(t.id).role === "member").length;
  const q = query.trim().toLocaleLowerCase("pl");
  const visible = trips.filter((t) => {
    const role = metaOf(t.id).role;
    if (filter === "owned" && role !== "owner") return false;
    if (filter === "shared" && role !== "member") return false;
    if (!q) return true;
    return [t.title, t.destination, t.country, ...t.diary.flatMap((e) => [e.title, e.text])].some((x) => x.toLocaleLowerCase("pl").includes(q));
  });
  const sorted = [...visible].sort(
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
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <Link href="/dworzec" className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-muted transition-colors hover:bg-chip hover:text-ink" title="Nawigacja po dworcu: jak dojść na peron">
            <TrainFront className="size-4" /> <span className="hidden sm:inline">Dworzec</span>
          </Link>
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
              title="Usuwa wszystkie Twoje podróże z bazy danych oraz ustawienia, klucze API i zapamiętane dane miejsc z przeglądarki"
              onClick={async () => {
                if (!window.confirm(`Usunąć WSZYSTKIE swoje podróże (${trips.length - sharedCount}) z dziennikami i zdjęciami, opuścić podróże udostępnione (${sharedCount}) i wyczyścić ustawienia i klucze API z przeglądarki?\n\nTego nie da się cofnąć. Jeśli chcesz je zachować, najpierw kliknij „Kopia zapasowa”.`)) return;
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
          <span className="ml-1 hidden max-w-[10rem] truncate text-xs text-muted md:inline" title={user.email}>{user.name}</span>
          <Button variant="ghost" size="sm" icon={<LogOut className="size-4" />} onClick={onLogout} title="Wyloguj">
            <span className="hidden sm:inline">Wyloguj</span>
          </Button>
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
            <p className="mt-6 text-xs text-muted">Podróże zapisują się na Twoim koncie. Możesz zaprosić znajomych, żeby planowali i prowadzili dziennik razem z Tobą.</p>
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            {[
              ["🗓️", "Plan dnia", "godziny, koszty, pinezki"],
              ["🗺️", "Mapa", "trasa każdego dnia"],
              ["💶", "Budżet", "kursy NBP na żywo"],
              ["🎒", "Pakowanie", "lista pod pogodę"],
              ["👥", "Razem", "zaproś znajomych"],
              ["📔", "Dziennik", "wspomnienia i zdjęcia"],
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
          <div className="mb-5 mt-4">
            <h1 className="font-display text-3xl font-semibold">Twoje podróże</h1>
            <p className="mt-1 text-sm text-muted">
              {next && nextIn !== null
                ? nextIn > 0
                  ? `Najbliższy wyjazd: ${next.destination}, za ${daysWord(nextIn)}.`
                  : `Teraz: ${next.destination}. Udanej podróży!`
                : `${trips.length} ${trips.length === 1 ? "podróż" : "podróże"} w planach.`}
            </p>
          </div>
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <label className="relative min-w-[14rem] flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <input
                className="field pl-9"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Szukaj: miejsce, tytuł, wspomnienie…"
                aria-label="Szukaj podróży"
              />
            </label>
            <Segmented
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all" as const, label: `Wszystkie (${trips.length})` },
                { value: "owned" as const, label: `Moje (${trips.length - sharedCount})` },
                { value: "shared" as const, label: `Udostępnione (${sharedCount})` },
              ]}
            />
          </div>
          {sorted.length === 0 && (
            <p className="mb-4 rounded-2xl border border-dashed border-line-strong px-4 py-6 text-center text-sm text-muted">
              {q ? `Nic nie pasuje do „${query.trim()}”.` : filter === "shared" ? "Nikt jeszcze nie udostępnił Ci podróży. Poproś znajomego o link z zaproszeniem." : "Brak podróży w tym widoku."}
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {sorted.map((t) => (
              <TripCard key={t.id} trip={t} meta={metaOf(t.id)} onOpen={() => onOpen(t.id)} />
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

function TripCard({ trip, meta, onOpen }: { trip: Trip; meta: TripMeta; onOpen: () => void }) {
  const rating = diaryRating(trip);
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
          {(meta.role === "member" || meta.members.length > 0) && (
            <p className="flex items-center gap-1.5 truncate text-brand-ink">
              <Share2 className="size-3.5 shrink-0" />
              {meta.role === "member" ? `Udostępnia: ${meta.owner.name}` : `Razem z: ${meta.members.map((m) => m.name).join(", ")}`}
            </p>
          )}
          {trip.diary.length > 0 && (
            <p className="flex items-center gap-1.5">
              <BookHeart className="size-3.5 shrink-0" /> {memoriesWord(trip.diary.length)}
              <span className="inline-flex items-center gap-0.5 text-warn"><Star className="size-3 fill-current" /> {rating.toFixed(1)}</span>
            </p>
          )}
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
