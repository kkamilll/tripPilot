"use client";

/** Wspólne części pamiętnika: karta wpisu, edytor wpisu i przeglądarka zdjęć. */
import { ChevronLeft, ChevronRight, ImagePlus, Loader2, MapPin, Pencil, Trash2, X } from "lucide-react";
import Link from "next/link";
import React, { useEffect, useState } from "react";
import { ACCEPT, photoUrl, uploadPhoto } from "@/components/diary/photos";
import { PlaceSearch } from "@/components/PlaceSearch";
import { Button, Card, cx, Field, IconButton, Modal } from "@/components/ui";
import { api, errorMessage } from "@/hooks/api";
import { MOODS } from "@/lib/catalog";
import { formatDay } from "@/lib/util";
import { LIMITS } from "@/lib/validate";
import type { DiaryEntry, PhotoMeta, Trip } from "@/types/trip";

export type TripLite = Pick<Trip, "id" | "title" | "startDate" | "endDate" | "lat" | "lng">;

export function EntryCard({
  entry: e,
  trip,
  onEdit,
  onDelete,
  onPhoto,
  compact,
}: {
  entry: DiaryEntry;
  trip?: TripLite;
  onEdit: () => void;
  onDelete: () => void;
  onPhoto: (i: number) => void;
  /** W albumie podróży: bez daty i linku do podróży (są w nagłówku dnia). */
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const long = e.text.length > 420;
  const max = compact ? 9 : 6;
  return (
    <Card className="overflow-hidden break-inside-avoid">
      {e.photos.length > 0 && (
        <div className={cx("grid gap-0.5", e.photos.length === 1 ? "grid-cols-1" : e.photos.length === 2 || e.photos.length === 4 ? "grid-cols-2" : "grid-cols-3")}>
          {e.photos.slice(0, max).map((p, i) => (
            <button key={p} type="button" className="relative block" onClick={() => onPhoto(i)} aria-label={`Zdjęcie ${i + 1}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photoUrl(p)} alt="" loading="lazy" className={cx("w-full object-cover", e.photos.length === 1 ? "max-h-[460px]" : "aspect-square")} />
              {i === max - 1 && e.photos.length > max && <span className="absolute inset-0 grid place-items-center bg-black/50 text-lg font-semibold text-white">+{e.photos.length - max}</span>}
            </button>
          ))}
        </div>
      )}
      <div className="p-4">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            {!compact && (
              <p className="text-xs text-muted first-letter:uppercase">
                {formatDay(e.date, true)} {e.mood > 0 && <span className="ml-1 normal-case">{MOODS[e.mood]}</span>}
              </p>
            )}
            {e.title && <h3 className="mt-0.5 font-display text-lg font-semibold">{e.title}{compact && e.mood > 0 && <span className="ml-2 text-base">{MOODS[e.mood]}</span>}</h3>}
            {!e.title && compact && e.mood > 0 && <span className="text-base">{MOODS[e.mood]}</span>}
            {!e.title && !e.text && (
              <button type="button" onClick={onEdit} className="text-sm font-medium text-brand-ink hover:underline print:hidden">
                Dopisz, jak było…
              </button>
            )}
          </div>
          <div className="flex gap-0.5 print:hidden">
            <IconButton label="Edytuj wpis" onClick={onEdit}><Pencil className="size-4" /></IconButton>
            <IconButton label="Usuń wpis" onClick={onDelete}><Trash2 className="size-4" /></IconButton>
          </div>
        </div>
        {(e.place || (trip && !compact)) && (
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            {e.place && <span className="inline-flex items-center gap-1"><MapPin className="size-3" /> {e.place.name}</span>}
            {trip && !compact && <Link href={`/trips/${encodeURIComponent(trip.id)}?tab=memories`} className="rounded-full bg-chip px-2 py-0.5 font-medium text-ink-2 hover:text-ink">✈️ {trip.title}</Link>}
          </p>
        )}
        {e.text && (
          <>
            <p className={cx("mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-2", long && !open && "line-clamp-6 print:line-clamp-none")}>{e.text}</p>
            {long && <button type="button" className="mt-1 text-xs font-medium text-brand-ink hover:underline print:hidden" onClick={() => setOpen(!open)}>{open ? "Zwiń" : "Czytaj dalej"}</button>}
          </>
        )}
      </div>
    </Card>
  );
}

export function EntryEditor({
  initial,
  trips,
  onSaved,
  onClose,
}: {
  initial: DiaryEntry;
  trips: TripLite[];
  onSaved: (e: DiaryEntry, meta: Record<string, PhotoMeta>) => void;
  onClose: () => void;
}) {
  const [e, setE] = useState(initial);
  const [placeQuery, setPlaceQuery] = useState("");
  const [uploading, setUploading] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [meta, setMeta] = useState<Record<string, PhotoMeta>>({});
  const [dateTouched, setDateTouched] = useState(!!initial.id);
  const [dateFromPhoto, setDateFromPhoto] = useState(false);
  const set = <K extends keyof DiaryEntry>(k: K, v: DiaryEntry[K]) => setE((x) => ({ ...x, [k]: v }));
  const trip = e.tripId ? trips.find((t) => t.id === e.tripId) : undefined;
  const near = trip && trip.lat !== null && trip.lng !== null ? { lat: trip.lat, lng: trip.lng } : null;

  async function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    const room = LIMITS.photosPerEntry - e.photos.length - uploading;
    const list = Array.from(files).slice(0, Math.max(0, room));
    if (files.length > room) setError(`Wpis może mieć najwyżej ${LIMITS.photosPerEntry} zdjęć`);
    setUploading((n) => n + list.length);
    for (const f of list) {
      try {
        const up = await uploadPhoto(f);
        setE((x) => ({ ...x, photos: [...x.photos, up.name] }));
        setMeta((m) => ({ ...m, [up.name]: up.meta }));
        // Nowy wpis bez ręcznie wybranej daty dostaje datę zrobienia pierwszego zdjęcia.
        if (up.meta.takenAt && !dateTouched) {
          const d = up.meta.takenAt.slice(0, 10);
          setE((x) => ({ ...x, date: d }));
          setDateTouched(true);
          setDateFromPhoto(true);
        }
      } catch (err) {
        setError(`${f.name}: ${errorMessage(err)}`);
      } finally {
        setUploading((n) => n - 1);
      }
    }
  }

  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    setError("");
    if (!e.title.trim() && !e.text.trim() && !e.photos.length) return setError("Dodaj tytuł, treść albo zdjęcie");
    setBusy(true);
    try {
      const body = { date: e.date, title: e.title, text: e.text, place: e.place, mood: e.mood, tripId: e.tripId, photos: e.photos };
      const r = e.id
        ? await api<{ entry: DiaryEntry }>(`/api/diary/${encodeURIComponent(e.id)}`, { method: "PUT", json: body })
        : await api<{ entry: DiaryEntry }>("/api/diary", { method: "POST", json: body });
      onSaved(r.entry, meta);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={e.id ? "Edytuj wpis" : "Nowy wpis"}
      onClose={onClose}
      wide
      footer={
        <>
          <Button onClick={onClose}>Anuluj</Button>
          <Button type="submit" form="entry-form" variant="primary" disabled={busy || uploading > 0} icon={busy ? <Loader2 className="size-4 animate-spin" /> : undefined}>
            {uploading > 0 ? "Wysyłanie zdjęć…" : "Zapisz"}
          </Button>
        </>
      }
    >
      <form id="entry-form" onSubmit={save} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-[auto_1fr]">
          <Field label="Data" hint={dateFromPhoto ? "Ustawiona z daty zdjęcia" : undefined}>
            <input
              className="field"
              type="date"
              value={e.date}
              onChange={(x) => {
                set("date", x.target.value);
                setDateTouched(true);
                setDateFromPhoto(false);
              }}
              required
            />
          </Field>
          <Field label="Tytuł">
            <input className="field" value={e.title} onChange={(x) => set("title", x.target.value)} placeholder="np. Zachód słońca na Miradouro" maxLength={120} autoFocus={!e.id} />
          </Field>
        </div>
        <Field label="Jak było?">
          <textarea className="field min-h-40 leading-relaxed" value={e.text} onChange={(x) => set("text", x.target.value)} maxLength={LIMITS.diaryText} placeholder="Co dziś przeżyłeś, co zjadłeś, kogo spotkałeś…" />
        </Field>
        <Field label="Nastrój" group>
          <div className="flex gap-1">
            {MOODS.map((m, i) => (
              <button
                key={i}
                type="button"
                onClick={() => set("mood", i)}
                aria-pressed={e.mood === i}
                className={cx("grid size-10 place-items-center rounded-xl text-xl transition-colors", e.mood === i ? "bg-brand-soft ring-2 ring-brand" : "bg-chip hover:bg-line")}
                title={i ? `Nastrój ${i}/5` : "Bez nastroju"}
              >
                {m || <X className="size-4 text-muted" />}
              </button>
            ))}
          </div>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Podróż (opcjonalnie)">
            <select className="field" value={e.tripId ?? ""} onChange={(x) => set("tripId", x.target.value || null)}>
              <option value="">Bez podróży</option>
              {trips.map((t) => (
                <option key={t.id} value={t.id}>{t.title}</option>
              ))}
            </select>
          </Field>
          <Field label="Miejsce (opcjonalnie)" group={!!e.place}>
            {e.place ? (
              <div className="flex items-center gap-2 rounded-xl border border-line bg-sunken px-3 py-2 text-sm">
                <MapPin className="size-4 shrink-0 text-brand" />
                <span className="min-w-0 flex-1 truncate">{e.place.name}</span>
                <button type="button" className="text-xs text-muted hover:text-ink" onClick={() => set("place", null)}>Zmień</button>
              </div>
            ) : (
              <PlaceSearch
                value={placeQuery}
                onChange={setPlaceQuery}
                near={near}
                placeholder="Gdzie to było?"
                onPick={(p) => {
                  set("place", { name: p.name, address: p.address, lat: p.lat, lng: p.lng });
                  setPlaceQuery("");
                }}
              />
            )}
          </Field>
        </div>
        <Field label={`Zdjęcia (${e.photos.length}/${LIMITS.photosPerEntry})`} hint="Zdjęcia z GPS same pojawią się na mapie wspomnień." group>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {e.photos.map((p, i) => (
              <div key={p} className="group relative aspect-square overflow-hidden rounded-xl bg-chip">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoUrl(p)} alt="" className="size-full object-cover" />
                <div className="absolute inset-x-1 bottom-1 flex justify-between opacity-90">
                  {i > 0 ? (
                    <button type="button" className="grid size-6 place-items-center rounded-full bg-black/60 text-white" aria-label="Przesuń wcześniej" onClick={() => set("photos", move(e.photos, i, -1))}>
                      <ChevronLeft className="size-3.5" />
                    </button>
                  ) : <span />}
                  {i < e.photos.length - 1 && (
                    <button type="button" className="grid size-6 place-items-center rounded-full bg-black/60 text-white" aria-label="Przesuń dalej" onClick={() => set("photos", move(e.photos, i, 1))}>
                      <ChevronRight className="size-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => set("photos", e.photos.filter((x) => x !== p))}
                  className="absolute right-1 top-1 grid size-7 place-items-center rounded-full bg-black/60 text-white opacity-90 hover:opacity-100"
                  aria-label="Usuń zdjęcie"
                >
                  <X className="size-4" />
                </button>
              </div>
            ))}
            {Array.from({ length: uploading }, (_, i) => (
              <div key={`u${i}`} className="grid aspect-square place-items-center rounded-xl bg-chip text-muted"><Loader2 className="size-5 animate-spin" /></div>
            ))}
            {e.photos.length + uploading < LIMITS.photosPerEntry && (
              <label className="grid aspect-square cursor-pointer place-items-center rounded-xl border-2 border-dashed border-line-strong text-muted hover:border-brand hover:text-brand">
                <span className="flex flex-col items-center gap-1 text-xs"><ImagePlus className="size-6" /> Dodaj</span>
                <input
                  type="file"
                  accept={ACCEPT}
                  multiple
                  className="sr-only"
                  onChange={(x) => {
                    void addPhotos(x.target.files);
                    x.target.value = "";
                  }}
                />
              </label>
            )}
          </div>
        </Field>
        {error && <p role="alert" className="rounded-xl bg-bad/10 px-3 py-2 text-sm text-bad">{error}</p>}
      </form>
    </Modal>
  );
}

function move<T>(list: T[], i: number, by: number): T[] {
  const out = list.slice();
  const [x] = out.splice(i, 1);
  out.splice(i + by, 0, x);
  return out;
}

export function PhotoViewer({ photos, i, caption, onMove, onClose }: { photos: string[]; i: number; caption?: (name: string) => string; onMove: (i: number) => void; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight" && i < photos.length - 1) onMove(i + 1);
      if (e.key === "ArrowLeft" && i > 0) onMove(i - 1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [i, photos.length, onMove, onClose]);
  const text = caption?.(photos[i]);
  return (
    <div className="fixed inset-0 z-[1500] grid place-items-center bg-black/90 p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label="Zdjęcie">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photoUrl(photos[i])} alt="" className="max-h-full max-w-full rounded-lg object-contain" onClick={(e) => e.stopPropagation()} />
      <button type="button" className="absolute right-4 top-4 grid size-10 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25" onClick={onClose} aria-label="Zamknij"><X className="size-5" /></button>
      {i > 0 && <button type="button" className="absolute left-4 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25" onClick={(e) => { e.stopPropagation(); onMove(i - 1); }} aria-label="Poprzednie"><ChevronLeft className="size-6" /></button>}
      {i < photos.length - 1 && <button type="button" className="absolute right-4 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25" onClick={(e) => { e.stopPropagation(); onMove(i + 1); }} aria-label="Następne"><ChevronRight className="size-6" /></button>}
      <p className="absolute bottom-4 max-w-[90vw] truncate text-center text-sm text-white/80">{text ? `${text} · ` : ""}{i + 1} / {photos.length}</p>
    </div>
  );
}
