"use client";

/**
 * Wspomnienia z podróży: album dzień po dniu (z wydrukiem do PDF), mapa wspomnień
 * i studio (film, GIF, plakat z trasą). Źródłem są wpisy pamiętnika przypisane do podróży.
 */
import { BookHeart, Camera, Clapperboard, ImagePlus, Images, Loader2, MapPinned, Plus, Printer } from "lucide-react";
import React, { useMemo, useState } from "react";
import { EntryCard, EntryEditor, PhotoViewer, type TripLite } from "@/components/diary/parts";
import { ImportDialog } from "@/components/trip/memories/ImportDialog";
import { MemoryMap } from "@/components/trip/memories/MemoryMap";
import { Studio } from "@/components/trip/memories/Studio";
import { memoryPlaces, tripMemories } from "@/components/trip/memories/data";
import { Button, Card, Empty, Segmented } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { errorMessage } from "@/hooks/api";
import { useDiary } from "@/hooks/useDiary";
import { dayColor } from "@/lib/catalog";
import { formatDay, plural, todayIso } from "@/lib/util";
import type { DiaryEntry, Trip } from "@/types/trip";

type View = "album" | "map" | "studio";

export function MemoriesTab({ trip }: { trip: Trip }) {
  const toast = useToast();
  const diary = useDiary();
  const [view, setView] = useState<View>("album");
  const [editing, setEditing] = useState<DiaryEntry | null>(null);
  const [importing, setImporting] = useState(false);
  const [viewer, setViewer] = useState<{ photos: string[]; i: number } | null>(null);

  const mem = useMemo(() => tripMemories(trip, diary.entries ?? [], diary.photos), [trip, diary.entries, diary.photos]);
  const places = useMemo(() => memoryPlaces(mem), [mem]);
  const tripLite: TripLite = { id: trip.id, title: trip.title, startDate: trip.startDate, endDate: trip.endDate, lat: trip.lat, lng: trip.lng };
  const caption = (name: string) => {
    const p = mem.photos.find((x) => x.name === name);
    return p ? [p.entry.title, p.entry.place?.name, formatDay(p.entry.date)].filter(Boolean).join(" · ") : "";
  };

  function newEntry(date?: string): DiaryEntry {
    const today = todayIso();
    const d = date ?? (today < trip.startDate ? trip.startDate : today > trip.endDate ? trip.endDate : today);
    const now = new Date().toISOString();
    return { id: "", date: d, title: "", text: "", place: null, mood: 0, tripId: trip.id, photos: [], createdAt: now, updatedAt: now };
  }

  async function remove(e: DiaryEntry) {
    if (!window.confirm(`Usunąć wpis „${e.title || formatDay(e.date)}” razem ze zdjęciami?`)) return;
    try {
      await diary.remove(e.id);
    } catch (err) {
      toast(errorMessage(err));
    }
  }

  if (!diary.entries)
    return diary.error ? (
      <p className="rounded-xl bg-bad/10 px-3 py-2 text-sm text-bad">
        {diary.error} <button className="underline" onClick={() => void diary.reload()}>Spróbuj ponownie</button>
      </p>
    ) : (
      <div className="grid place-items-center py-16 text-muted"><Loader2 className="size-6 animate-spin" /></div>
    );

  const days = new Set(mem.entries.map((e) => e.date)).size;
  const outside = mem.entries.filter((e) => mem.dayOf(e) < 0);

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center gap-3 p-4 print:hidden">
        <BookHeart className="size-5 shrink-0 text-brand" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">
            {mem.entries.length
              ? [plural(mem.entries.length, ["wpis", "wpisy", "wpisów"]), plural(mem.photos.length, ["zdjęcie", "zdjęcia", "zdjęć"]), plural(days, ["dzień", "dni", "dni"]), places.length ? plural(places.length, ["miejsce", "miejsca", "miejsc"]) : ""].filter(Boolean).join(" · ")
              : "Wspomnienia z tej podróży"}
          </p>
          <p className="text-xs text-muted">Album, mapa, film i GIF powstają z Twoich wpisów i zdjęć. Widzisz je tylko Ty.</p>
        </div>
        <Button icon={<ImagePlus className="size-4" />} onClick={() => setImporting(true)}>Dodaj zdjęcia z wyjazdu</Button>
        <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setEditing(newEntry())}>Nowy wpis</Button>
      </Card>

      {mem.entries.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <Segmented
            value={view}
            onChange={setView}
            options={[
              { value: "album" as const, label: <span className="inline-flex items-center gap-1"><Images className="size-3.5" /> Album</span> },
              { value: "map" as const, label: <span className="inline-flex items-center gap-1"><MapPinned className="size-3.5" /> Mapa wspomnień</span> },
              { value: "studio" as const, label: <span className="inline-flex items-center gap-1"><Clapperboard className="size-3.5" /> Film, GIF, plakat</span> },
            ]}
          />
          {view === "album" && <Button size="sm" variant="ghost" icon={<Printer className="size-3.5" />} onClick={() => window.print()}>Drukuj / PDF</Button>}
        </div>
      )}

      {!mem.entries.length ? (
        <>
          <Empty
            icon={<Camera className="size-5" />}
            title="Jeszcze nie ma wspomnień"
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="primary" icon={<ImagePlus className="size-4" />} onClick={() => setImporting(true)}>Dodaj zdjęcia z wyjazdu</Button>
                <Button icon={<Plus className="size-4" />} onClick={() => setEditing(newEntry())}>Napisz wpis</Button>
              </div>
            }
          >
            Wrzuć zdjęcia z całego wyjazdu: same ułożą się w dni według daty zrobienia, a te z GPS trafią na mapę. Potem zrobisz z nich film, GIF-a albo album do wydruku.
          </Empty>
          {trip.days.some((d) => d.items.some((i) => i.place)) && (
            <Card className="p-4">
              <p className="mb-3 text-sm font-medium">Już teraz możesz zrobić plakat z trasą z planu:</p>
              <Studio trip={trip} mem={mem} />
            </Card>
          )}
        </>
      ) : view === "album" ? (
        <div className="space-y-8">
          <div className="hidden print:block">
            <h1 className="font-display text-3xl font-semibold">{trip.title}</h1>
            <p className="text-sm text-muted">{[trip.destination, trip.country].filter(Boolean).join(", ")}</p>
          </div>
          {trip.days.map((day, i) => {
            const list = mem.entries.filter((e) => e.date === day.date);
            return (
              <section key={day.date} className={list.length ? "" : "print:hidden"}>
                <div className="mb-3 flex items-center gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl font-display text-sm font-semibold text-white" style={{ background: dayColor(i) }}>{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-muted first-letter:uppercase">{formatDay(day.date, true)}</p>
                    <h2 className="truncate font-display text-lg font-semibold">{day.title || list.find((e) => e.title)?.title || `Dzień ${i + 1}`}</h2>
                  </div>
                  <Button size="sm" variant="ghost" className="print:hidden" icon={<Plus className="size-3.5" />} onClick={() => setEditing(newEntry(day.date))}>Wpis</Button>
                </div>
                {list.length ? (
                  <div className="columns-1 gap-4 space-y-4 md:columns-2">
                    {list.map((e) => (
                      <EntryCard key={e.id} entry={e} compact onEdit={() => setEditing(e)} onDelete={() => void remove(e)} onPhoto={(k) => setViewer({ photos: e.photos, i: k })} />
                    ))}
                  </div>
                ) : (
                  <p className="rounded-2xl border border-dashed border-line px-4 py-3 text-sm text-muted">Brak wspomnień z tego dnia.</p>
                )}
              </section>
            );
          })}
          {outside.length > 0 && (
            <section>
              <h2 className="mb-3 font-display text-lg font-semibold">Poza datami podróży</h2>
              <div className="columns-1 gap-4 space-y-4 md:columns-2">
                {outside.map((e) => (
                  <EntryCard key={e.id} entry={e} onEdit={() => setEditing(e)} onDelete={() => void remove(e)} onPhoto={(k) => setViewer({ photos: e.photos, i: k })} />
                ))}
              </div>
            </section>
          )}
        </div>
      ) : view === "map" ? (
        <MemoryMap trip={trip} mem={mem} onPhoto={(photos, i) => setViewer({ photos, i })} />
      ) : (
        <Studio trip={trip} mem={mem} />
      )}

      {editing && (
        <EntryEditor
          initial={editing}
          trips={[tripLite]}
          onClose={() => setEditing(null)}
          onSaved={(saved, meta) => {
            diary.upsert(saved, meta);
            setEditing(null);
            toast("Zapisano wpis");
          }}
        />
      )}
      {importing && (
        <ImportDialog
          trip={trip}
          onClose={() => setImporting(false)}
          onDone={(created, meta) => {
            for (const e of created) diary.upsert(e, meta);
          }}
        />
      )}
      {viewer && <PhotoViewer {...viewer} caption={caption} onClose={() => setViewer(null)} onMove={(i) => setViewer({ ...viewer, i })} />}
    </div>
  );
}
