"use client";

/** Widok jednej podróży: nagłówek, pogoda i zakładki Plan / Mapa / Wspomnienia / Budżet / Pakowanie. */
import { ArrowLeft, CalendarDays, CloudOff, Loader2, LogOut, Pencil, Share2, Trash2, Users } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useAiStatus } from "@/components/AiBanner";
import { useUser } from "@/components/AppShell";
import { ShareModal } from "@/components/ShareModal";
import { BudgetTab } from "@/components/trip/BudgetTab";
import { MapTab } from "@/components/trip/MapTab";
import { MemoriesTab } from "@/components/trip/memories/MemoriesTab";
import { PackingTab } from "@/components/trip/PackingTab";
import { PlanTab } from "@/components/trip/PlanTab";
import { useForecast, WeatherStrip } from "@/components/trip/Weather";
import { TripForm } from "@/components/TripForm";
import { Button, IconButton, Segmented } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { api, errorMessage } from "@/hooks/api";
import { useTrip } from "@/hooks/useTrip";
import { coverStyle } from "@/lib/catalog";
import { daysUntil, daysWord, formatRange } from "@/lib/util";
import type { Day } from "@/types/trip";

type Tab = "plan" | "map" | "memories" | "budget" | "packing";
const TABS: { value: Tab; label: string }[] = [
  { value: "plan", label: "Plan dnia" },
  { value: "map", label: "Mapa" },
  { value: "memories", label: "Wspomnienia" },
  { value: "budget", label: "Budżet" },
  { value: "packing", label: "Pakowanie" },
];

const CHUNK = 4;

export type AiProgress = { done: number; total: number; dates: string[] } | null;

export function TripPage({ id }: { id: string }) {
  const { user } = useUser();
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const { trip, meta, error, saving, update, reload } = useTrip(id);
  const ai = useAiStatus();
  const forecast = useForecast(trip);
  const [tab, setTab] = useState<Tab>(() => {
    const t = params.get("tab");
    return TABS.some((x) => x.value === t) ? (t as Tab) : "plan";
  });
  const [editing, setEditing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [progress, setProgress] = useState<AiProgress>(null);
  const [focusDay, setFocusDay] = useState<string | null>(null);
  const autoStarted = useRef(false);

  /** Plan AI dla podanych dni, partiami po 4 dni; każda gotowa partia od razu trafia do planu. */
  const generate = useCallback(
    async (dates: string[], wishes: string) => {
      if (!dates.length) return;
      const total = dates.length;
      let done = 0;
      try {
        for (let i = 0; i < dates.length; i += CHUNK) {
          const part = dates.slice(i, i + CHUNK);
          setProgress({ done, total, dates: part });
          const r = await api<{ days: Day[] }>(`/api/trips/${encodeURIComponent(id)}/plan`, { method: "POST", json: { dates: part, wishes } });
          const byDate = new Map(r.days.map((d) => [d.date, d]));
          update((t) => ({ ...t, days: t.days.map((d) => byDate.get(d.date) ?? d) }));
          done += part.length;
        }
        toast(`Gotowe: plan na ${daysWord(total)}`);
      } catch (e) {
        toast(done ? `Ułożono ${daysWord(done)}, reszta nie wyszła: ${errorMessage(e)}` : errorMessage(e));
      } finally {
        setProgress(null);
      }
    },
    [id, update, toast]
  );

  // Nowa podróż z zaznaczonym „ułóż plan z AI”: startujemy od razu po wczytaniu.
  useEffect(() => {
    if (autoStarted.current || !trip || !ai?.configured || params.get("ai") !== "all") return;
    autoStarted.current = true;
    router.replace(`/trips/${encodeURIComponent(id)}`);
    void generate(trip.days.map((d) => d.date), "");
  }, [trip, ai, params, id, router, generate]);

  if (error && !trip)
    return (
      <div className="py-16 text-center">
        <p className="font-display text-lg font-semibold">{error}</p>
        <Link href="/" className="mt-4 inline-block text-sm font-medium text-brand-ink hover:underline">← Wróć do podróży</Link>
      </div>
    );
  if (!trip || !meta)
    return (
      <div className="grid place-items-center py-24 text-muted">
        <Loader2 className="size-6 animate-spin" />
      </div>
    );

  const owner = meta.role === "owner";
  const until = daysUntil(trip.startDate);
  const people = [meta.owner.name, ...meta.members.map((m) => m.name)];

  async function remove() {
    if (!trip) return;
    const q = owner ? `Usunąć podróż „${trip.title}” razem z planem, budżetem i listą pakowania? Wpisy w pamiętniku zostaną.` : `Opuścić podróż „${trip.title}”?`;
    if (!window.confirm(q)) return;
    try {
      await api(`/api/trips/${encodeURIComponent(trip.id)}`, { method: "DELETE" });
      router.push("/");
    } catch (e) {
      toast(errorMessage(e));
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2 print:hidden">
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
          <ArrowLeft className="size-4" /> Podróże
        </Link>
        <span className="text-xs text-muted" aria-live="polite">
          {saving === "saving" ? "Zapisywanie…" : saving === "error" ? (
            <span className="inline-flex items-center gap-1 text-bad"><CloudOff className="size-3.5" /> Nie zapisano, ponawiam…</span>
          ) : "Zapisano"}
        </span>
      </div>

      <header className="overflow-hidden rounded-3xl text-white print:rounded-none print:!bg-none print:text-ink" style={coverStyle(trip.id)}>
        <div className="flex flex-wrap items-end justify-between gap-4 p-5 sm:p-7">
          <div className="min-w-0">
            <p className="text-sm font-medium opacity-90">{[trip.destination, trip.country].filter(Boolean).join(", ")}</p>
            <h1 className="mt-1 font-display text-3xl font-semibold leading-tight sm:text-4xl">{trip.title}</h1>
            <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm opacity-90">
              <span className="inline-flex items-center gap-1"><CalendarDays className="size-4" /> {formatRange(trip.startDate, trip.endDate)} · {daysWord(trip.days.length)}</span>
              <span className="inline-flex items-center gap-1"><Users className="size-4" /> {trip.travelers} os.{people.length > 1 ? ` · planują: ${people.join(", ")}` : ""}</span>
              {until !== null && until > 0 && <span>· za {daysWord(until)}</span>}
            </p>
          </div>
          <div className="flex gap-1.5 print:hidden">
            <Button size="sm" className="!border-white/30 !bg-white/15 !text-white hover:!bg-white/25" icon={<Share2 className="size-3.5" />} onClick={() => setSharing(true)}>
              Udostępnij
            </Button>
            <IconButton label="Ustawienia podróży" className="!text-white hover:!bg-white/20" onClick={() => setEditing(true)}>
              <Pencil className="size-4" />
            </IconButton>
            <IconButton label={owner ? "Usuń podróż" : "Opuść podróż"} className="!text-white hover:!bg-white/20" onClick={() => void remove()}>
              {owner ? <Trash2 className="size-4" /> : <LogOut className="size-4" />}
            </IconButton>
          </div>
        </div>
      </header>

      {tab !== "memories" && <WeatherStrip forecast={forecast} trip={trip} />}

      <div className="print:hidden">
        <Segmented
          value={tab}
          onChange={(t) => {
            setTab(t);
            router.replace(t === "plan" ? `/trips/${encodeURIComponent(id)}` : `/trips/${encodeURIComponent(id)}?tab=${t}`, { scroll: false });
          }}
          options={TABS}
        />
      </div>

      {tab === "plan" && (
        <PlanTab
          trip={trip}
          update={update}
          forecast={forecast}
          ai={ai}
          progress={progress}
          generate={generate}
          onShowOnMap={(date) => {
            setFocusDay(date);
            setTab("map");
          }}
        />
      )}
      {tab === "map" && <MapTab trip={trip} focusDay={focusDay} />}
      {tab === "memories" && <MemoriesTab trip={trip} />}
      {tab === "budget" && <BudgetTab trip={trip} update={update} people={people} me={user.name} />}
      {tab === "packing" && <PackingTab trip={trip} update={update} forecast={forecast} />}

      {editing && (
        <TripForm
          initial={trip}
          isNew={false}
          onClose={() => setEditing(false)}
          onSave={async (t) => {
            update((cur) => ({ ...cur, ...t, days: t.days.map((d) => cur.days.find((c) => c.date === d.date) ?? d), expenses: cur.expenses, packing: cur.packing }));
            setEditing(false);
          }}
        />
      )}
      {sharing && (
        <ShareModal
          trip={trip}
          meta={meta}
          user={user}
          refresh={reload}
          onLeave={() => router.push("/")}
          onClose={() => setSharing(false)}
        />
      )}
    </div>
  );
}
