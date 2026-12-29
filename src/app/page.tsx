"use client";

import { CalendarDays, Loader2, MapPin, Plus, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useCallback, useEffect, useState } from "react";
import { AiBanner, useAiStatus } from "@/components/AiBanner";
import { AppShell } from "@/components/AppShell";
import { newTrip, TripForm } from "@/components/TripForm";
import { Badge, Button, Card, Empty } from "@/components/ui";
import { api, errorMessage } from "@/hooks/api";
import { coverStyle } from "@/lib/catalog";
import { daysUntil, daysWord, formatRange, tripStatus, type TripStatus } from "@/lib/util";
import type { Trip, TripMeta } from "@/types/trip";

export default function Page() {
  return (
    <AppShell>
      <TripsHome />
    </AppShell>
  );
}

type Item = { trip: Trip; meta: TripMeta };

const GROUPS: { status: TripStatus; title: string }[] = [
  { status: "ongoing", title: "W trakcie" },
  { status: "upcoming", title: "Nadchodzące" },
  { status: "completed", title: "Zakończone" },
];

function TripsHome() {
  const router = useRouter();
  const ai = useAiStatus();
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems((await api<{ trips: Item[] }>("/api/trips")).trips);
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function create(t: Trip, opts: { planWithAi: boolean }) {
    await api(`/api/trips/${encodeURIComponent(t.id)}`, { method: "PUT", json: { trip: t } });
    router.push(`/trips/${encodeURIComponent(t.id)}${opts.planWithAi ? "?ai=all" : ""}`);
  }

  const sorted = (items ?? []).slice().sort((a, b) => a.trip.startDate.localeCompare(b.trip.startDate));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold">Twoje podróże</h1>
          <p className="mt-1 text-sm text-muted">Planuj sam albo ze znajomymi: każda podróż może mieć współtwórców.</p>
        </div>
        <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>
          Nowa podróż
        </Button>
      </div>

      <AiBanner ai={ai} />

      {error && (
        <p className="rounded-xl bg-bad/10 px-3 py-2 text-sm text-bad">
          {error} <button className="underline" onClick={() => void load()}>Spróbuj ponownie</button>
        </p>
      )}
      {!items && !error && (
        <div className="grid place-items-center py-16 text-muted">
          <Loader2 className="size-6 animate-spin" />
        </div>
      )}
      {items && !items.length && (
        <Empty
          icon={<MapPin className="size-5" />}
          title="Nie masz jeszcze żadnej podróży"
          action={<Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>Zaplanuj pierwszą podróż</Button>}
        >
          Wybierz cel i daty, a TripPilot ułoży plan dnia, policzy budżet i przygotuje listę pakowania.
        </Empty>
      )}

      {GROUPS.map(({ status, title }) => {
        const list = sorted.filter((i) => tripStatus(i.trip) === status);
        if (status === "completed") list.reverse();
        if (!list.length) return null;
        return (
          <section key={status}>
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">{title}</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((i) => (
                <TripCard key={i.trip.id} {...i} />
              ))}
            </div>
          </section>
        );
      })}

      {creating && <TripForm initial={newTrip()} isNew aiReady={!!ai?.configured} onSave={create} onClose={() => setCreating(false)} />}
    </div>
  );
}

function TripCard({ trip, meta }: Item) {
  const until = daysUntil(trip.startDate);
  const planned = trip.days.filter((d) => d.items.length).length;
  const people = meta.members.length + 1;
  return (
    <Link href={`/trips/${encodeURIComponent(trip.id)}`} className="group block">
      <Card className="overflow-hidden transition-shadow group-hover:shadow-lg">
        <div className="relative h-28 p-4 text-white" style={coverStyle(trip.id)}>
          <p className="text-xs font-medium opacity-90">{[trip.destination, trip.country].filter(Boolean).join(", ")}</p>
          <h3 className="mt-1 line-clamp-2 font-display text-xl font-semibold leading-tight">{trip.title}</h3>
          {until !== null && until > 0 && <span className="absolute right-3 top-3 rounded-full bg-black/25 px-2 py-0.5 text-[11px] font-medium">za {daysWord(until)}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2 p-4 text-xs text-muted">
          <span className="inline-flex items-center gap-1"><CalendarDays className="size-3.5" /> {formatRange(trip.startDate, trip.endDate)}</span>
          <Badge tone={planned === trip.days.length && planned ? "ok" : planned ? "warn" : "muted"}>
            {planned}/{trip.days.length} dni z planem
          </Badge>
          {people > 1 && (
            <Badge tone="brand"><Users className="size-3" /> {people}</Badge>
          )}
          {meta.role === "member" && <span>od {meta.owner.name}</span>}
        </div>
      </Card>
    </Link>
  );
}
