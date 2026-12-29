"use client";

/**
 * Pamiętnik: prywatne wpisy ze zdjęciami. Działa niezależnie od planów; wpis można (nie trzeba)
 * przypisać do podróży. Album, mapa wspomnień, film i GIF z wpisów danej podróży są w jej
 * zakładce „Wspomnienia”.
 */
import { BookHeart, Loader2, Plus, Search } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { EntryCard, EntryEditor, PhotoViewer, type TripLite } from "@/components/diary/parts";
import { Button, Empty } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { api, errorMessage } from "@/hooks/api";
import { formatDay, todayIso } from "@/lib/util";
import type { DiaryEntry, Trip, TripMeta } from "@/types/trip";

export function DiaryPage() {
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const [entries, setEntries] = useState<DiaryEntry[] | null>(null);
  const [trips, setTrips] = useState<TripLite[]>([]);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<string>(params.get("trip") ?? "all");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<DiaryEntry | null>(null);
  const [viewer, setViewer] = useState<{ photos: string[]; i: number } | null>(null);

  const load = useCallback(async () => {
    try {
      const [d, t] = await Promise.all([api<{ entries: DiaryEntry[] }>("/api/diary"), api<{ trips: { trip: Trip; meta: TripMeta }[] }>("/api/trips")]);
      setEntries(d.entries);
      setTrips(t.trips.map(({ trip }) => ({ id: trip.id, title: trip.title, startDate: trip.startDate, endDate: trip.endDate, lat: trip.lat, lng: trip.lng })));
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const tripById = useMemo(() => new Map(trips.map((t) => [t.id, t])), [trips]);

  const shown = (entries ?? []).filter((e) => {
    if (filter === "none" ? e.tripId : filter !== "all" && e.tripId !== filter) return false;
    const s = q.trim().toLowerCase();
    return !s || `${e.title} ${e.text} ${e.place?.name ?? ""}`.toLowerCase().includes(s);
  });

  const groups = useMemo(() => {
    const out: { key: string; label: string; list: DiaryEntry[] }[] = [];
    for (const e of shown) {
      const key = e.date.slice(0, 7);
      let g = out.at(-1);
      if (!g || g.key !== key) {
        const label = new Date(`${key}-01T12:00:00`).toLocaleDateString("pl-PL", { month: "long", year: "numeric" });
        g = { key, label, list: [] };
        out.push(g);
      }
      g.list.push(e);
    }
    return out;
  }, [shown]);

  function newEntry(): DiaryEntry {
    const tripId = filter !== "all" && filter !== "none" ? filter : null;
    const t = tripId ? tripById.get(tripId) : undefined;
    const today = todayIso();
    const date = t ? (today < t.startDate ? t.startDate : today > t.endDate ? t.endDate : today) : today;
    const now = new Date().toISOString();
    return { id: "", date, title: "", text: "", place: null, mood: 0, tripId, photos: [], createdAt: now, updatedAt: now };
  }

  async function remove(e: DiaryEntry) {
    if (!window.confirm(`Usunąć wpis „${e.title || formatDay(e.date)}” razem ze zdjęciami?`)) return;
    try {
      await api(`/api/diary/${encodeURIComponent(e.id)}`, { method: "DELETE" });
      setEntries((list) => list?.filter((x) => x.id !== e.id) ?? null);
    } catch (err) {
      toast(errorMessage(err));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold">Pamiętnik</h1>
          <p className="mt-1 text-sm text-muted">Twoje wspomnienia ze zdjęciami. Widzisz je tylko Ty.</p>
        </div>
        <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setEditing(newEntry())}>Nowy wpis</Button>
      </div>

      {(entries?.length ?? 0) > 0 && (
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-48 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <input className="field pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Szukaj we wpisach…" />
          </div>
          <select
            className="field w-auto"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              router.replace(e.target.value === "all" ? "/diary" : `/diary?trip=${encodeURIComponent(e.target.value)}`);
            }}
            aria-label="Podróż"
          >
            <option value="all">Wszystkie wpisy</option>
            <option value="none">Bez podróży</option>
            {trips.map((t) => (
              <option key={t.id} value={t.id}>{t.title}</option>
            ))}
          </select>
        </div>
      )}

      {error && <p className="rounded-xl bg-bad/10 px-3 py-2 text-sm text-bad">{error}</p>}
      {!entries && !error && <div className="grid place-items-center py-16 text-muted"><Loader2 className="size-6 animate-spin" /></div>}
      {entries && !shown.length && (
        <Empty icon={<BookHeart className="size-5" />} title={entries.length ? "Nic nie pasuje do filtra" : "Pamiętnik jest pusty"} action={<Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setEditing(newEntry())}>Napisz pierwszy wpis</Button>}>
          {entries.length ? "Zmień wyszukiwanie albo wybierz inną podróż." : "Zapisuj, co przeżyłeś: kilka zdań, zdjęcia i miejsce. Wpis możesz przypisać do podróży, ale nie musisz."}
        </Empty>
      )}

      {groups.map((g) => (
        <section key={g.key}>
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">{g.label}</h2>
          <div className="space-y-4">
            {g.list.map((e) => (
              <EntryCard
                key={e.id}
                entry={e}
                trip={e.tripId ? tripById.get(e.tripId) : undefined}
                onEdit={() => setEditing(e)}
                onDelete={() => void remove(e)}
                onPhoto={(i) => setViewer({ photos: e.photos, i })}
              />
            ))}
          </div>
        </section>
      ))}

      {editing && (
        <EntryEditor
          initial={editing}
          trips={trips}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setEntries((list) => {
              const rest = (list ?? []).filter((x) => x.id !== saved.id);
              return [saved, ...rest].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
            });
            setEditing(null);
            toast("Zapisano wpis");
          }}
        />
      )}
      {viewer && <PhotoViewer {...viewer} onClose={() => setViewer(null)} onMove={(i) => setViewer({ ...viewer, i })} />}
    </div>
  );
}
