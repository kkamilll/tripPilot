"use client";

import { BookHeart, ImagePlus, Loader2, Pencil, Plus, Star, Trash2, X } from "lucide-react";
import React, { useRef, useState } from "react";
import { Button, Card, cx, Empty, Field, IconButton, Modal } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import type { TripUpdater } from "@/hooks/useTrips";
import { memoriesWord, plural, todayIso, uid } from "@/lib/util";
import { LIMITS } from "@/lib/validate";
import type { DiaryEntry, Trip, User } from "@/types/trip";

export const photoUrl = (name: string) => `/api/photos/${encodeURIComponent(name)}`;

const formatDay = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString("pl-PL", { weekday: "short", day: "numeric", month: "long", year: "numeric" });
};

export function Stars({ value, onChange, size = "sm" }: { value: number; onChange?: (v: number) => void; size?: "sm" | "md" }) {
  const cls = size === "md" ? "size-6" : "size-3.5";
  if (!onChange)
    return (
      <span className="inline-flex text-warn" aria-label={`Ocena ${value} na 5`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Star key={n} className={cx(cls, n <= value ? "fill-current" : "opacity-30")} />
        ))}
      </span>
    );
  return (
    <span className="inline-flex" role="radiogroup" aria-label="Ocena">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={n === value}
          aria-label={`${n} na 5`}
          onClick={() => onChange(n)}
          className="rounded p-0.5 text-warn transition-transform hover:scale-110"
        >
          <Star className={cx(cls, n <= value ? "fill-current" : "opacity-30")} />
        </button>
      ))}
    </span>
  );
}

type Draft = { id: string | null; date: string; title: string; text: string; rating: number; photos: string[] };

const emptyDraft = (trip: Trip): Draft => {
  const today = todayIso();
  const date = trip.startDate && today < trip.startDate ? trip.startDate : trip.endDate && today > trip.endDate ? trip.endDate : today;
  return { id: null, date, title: "", text: "", rating: 5, photos: [] };
};

async function uploadPhoto(tripId: string, file: File): Promise<string> {
  const send = async () => {
    const body = new FormData();
    body.append("file", file);
    const res = await fetch(`/api/trips/${encodeURIComponent(tripId)}/photos`, { method: "POST", body, cache: "no-store" });
    const data = (await res.json().catch(() => ({}))) as { name?: string; error?: string };
    return { res, data };
  };
  let { res, data } = await send();
  // Zupełnie nowa podróż mogła jeszcze nie trafić do bazy: chwila i druga próba.
  if (res.status === 403) {
    await new Promise((r) => setTimeout(r, 1200));
    ({ res, data } = await send());
  }
  if (!res.ok || !data.name) throw new Error(data.error || "Nie udało się wysłać zdjęcia");
  return data.name;
}

export function DiaryTab({ trip, update, user }: { trip: Trip; update: TripUpdater; user: User }) {
  const toast = useToast();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [uploading, setUploading] = useState(0);
  const [preview, setPreview] = useState<{ entry: DiaryEntry; index: number } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const entries = [...trip.diary].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const avg = trip.diary.length ? trip.diary.reduce((s, e) => s + e.rating, 0) / trip.diary.length : 0;
  const photoCount = trip.diary.reduce((s, e) => s + e.photos.length, 0);

  async function addPhotos(files: FileList | null) {
    if (!files || !draft) return;
    const list = Array.from(files).slice(0, LIMITS.photosPerEntry - draft.photos.length);
    if (files.length > list.length) toast(`Maksymalnie ${LIMITS.photosPerEntry} zdjęć w jednym wpisie`);
    setUploading((n) => n + list.length);
    await Promise.all(
      list.map(async (f) => {
        try {
          if (f.size > 10 * 1024 * 1024) throw new Error(`${f.name}: zdjęcie jest za duże (maks. 10 MB)`);
          const name = await uploadPhoto(trip.id, f);
          setDraft((d) => (d ? { ...d, photos: [...d.photos, name].slice(0, LIMITS.photosPerEntry) } : d));
        } catch (e) {
          toast(e instanceof Error ? e.message : "Nie udało się wysłać zdjęcia");
        } finally {
          setUploading((n) => n - 1);
        }
      })
    );
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    if (!draft.title.trim() && !draft.text.trim()) return toast("Dodaj tytuł albo kilka słów o tym dniu");
    const entry: DiaryEntry = {
      id: draft.id ?? uid("diary"),
      date: draft.date || todayIso(),
      title: draft.title.trim().slice(0, LIMITS.medium) || "Wpis",
      text: draft.text.trim().slice(0, LIMITS.long * 2),
      rating: draft.rating,
      photos: draft.photos,
      author: trip.diary.find((x) => x.id === draft.id)?.author ?? user.name,
      createdAt: trip.diary.find((x) => x.id === draft.id)?.createdAt ?? new Date().toISOString(),
    };
    update((t) => ({ ...t, diary: draft.id ? t.diary.map((x) => (x.id === draft.id ? entry : x)) : [entry, ...t.diary] }));
    setDraft(null);
    toast(draft.id ? "Zapisano wpis" : "Dodano wspomnienie");
  }

  function remove(entry: DiaryEntry) {
    if (!window.confirm(`Usunąć wpis „${entry.title}”${entry.photos.length ? ` razem z ${entry.photos.length} zdjęciami` : ""}?`)) return;
    update((t) => ({ ...t, diary: t.diary.filter((x) => x.id !== entry.id) }));
    toast("Usunięto wpis");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold">Dziennik podróży</h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-muted">
            {trip.diary.length ? (
              <>
                {memoriesWord(trip.diary.length)} · {plural(photoCount, ["zdjęcie", "zdjęcia", "zdjęć"])} · <Stars value={Math.round(avg)} /> {avg.toFixed(1)}
              </>
            ) : (
              "Zapisuj wrażenia, oceny i zdjęcia z każdego dnia."
            )}
          </p>
        </div>
        {!draft && (
          <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setDraft(emptyDraft(trip))}>
            Nowe wspomnienie
          </Button>
        )}
      </div>

      {draft && (
        <Card className="p-4 sm:p-5">
          <form onSubmit={save} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-[10rem_1fr_auto]">
              <Field label="Dzień">
                <input className="field" type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} required />
              </Field>
              <Field label="Tytuł">
                <input className="field" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} maxLength={LIMITS.medium} placeholder="np. Zachód słońca na Trastevere" />
              </Field>
              <Field label="Ocena">
                <div className="flex h-[38px] items-center">
                  <Stars value={draft.rating} onChange={(rating) => setDraft({ ...draft, rating })} size="md" />
                </div>
              </Field>
            </div>
            <Field label="Wspomnienie">
              <textarea
                className="field min-h-[120px] resize-y"
                value={draft.text}
                onChange={(e) => setDraft({ ...draft, text: e.target.value })}
                maxLength={LIMITS.long * 2}
                placeholder="Co się wydarzyło? Co warto zapamiętać, polecić albo ominąć następnym razem?"
              />
            </Field>
            <div>
              <span className="mb-1 block text-xs font-medium text-muted">Zdjęcia ({draft.photos.length}/{LIMITS.photosPerEntry})</span>
              <div className="flex flex-wrap gap-2">
                {draft.photos.map((p) => (
                  <div key={p} className="group relative size-20 overflow-hidden rounded-xl bg-chip">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photoUrl(p)} alt="" className="size-full object-cover" />
                    <button
                      type="button"
                      aria-label="Usuń zdjęcie"
                      onClick={() => setDraft({ ...draft, photos: draft.photos.filter((x) => x !== p) })}
                      className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-black/60 text-white opacity-90 hover:opacity-100"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ))}
                {Array.from({ length: uploading }, (_, i) => (
                  <div key={`u${i}`} className="grid size-20 place-items-center rounded-xl bg-chip">
                    <Loader2 className="size-5 animate-spin text-muted" />
                  </div>
                ))}
                {draft.photos.length + uploading < LIMITS.photosPerEntry && (
                  <button
                    type="button"
                    onClick={() => fileInput.current?.click()}
                    className="flex size-20 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-line-strong text-[11px] text-muted hover:border-brand hover:text-brand-ink"
                  >
                    <ImagePlus className="size-5" /> Dodaj
                  </button>
                )}
              </div>
              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                multiple
                className="hidden"
                onChange={(e) => {
                  void addPhotos(e.target.files);
                  e.target.value = "";
                }}
              />
              <p className="mt-1 text-[11px] text-muted">JPG, PNG, WebP lub GIF, do 10 MB. Zdjęcia widzą tylko osoby z dostępem do tej podróży.</p>
            </div>
            <div className="flex justify-end gap-2">
              <Button onClick={() => setDraft(null)}>Anuluj</Button>
              <Button type="submit" variant="primary" disabled={uploading > 0}>
                {uploading > 0 ? "Wysyłam zdjęcia…" : draft.id ? "Zapisz" : "Dodaj do dziennika"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {entries.length === 0 && !draft ? (
        <Empty
          icon={<BookHeart className="size-5" />}
          title="Dziennik jest pusty"
          action={<Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setDraft(emptyDraft(trip))}>Dodaj pierwsze wspomnienie</Button>}
        >
          Po każdym dniu dopisz kilka zdań, ocenę i zdjęcia. Osoby, które zaprosisz do podróży, też mogą tu pisać.
        </Empty>
      ) : (
        <ol className="space-y-3">
          {entries.map((e) => (
            <li key={e.id}>
              <Card className="p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted">{formatDay(e.date)}</p>
                    <h3 className="mt-0.5 font-display text-lg font-semibold text-ink">{e.title}</h3>
                    <p className="mt-0.5 flex items-center gap-2 text-xs text-muted">
                      <Stars value={e.rating} />
                      {e.author && <span>· {e.author}</span>}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-0.5">
                    <IconButton label="Edytuj wpis" onClick={() => setDraft({ id: e.id, date: e.date, title: e.title, text: e.text, rating: e.rating, photos: e.photos })}>
                      <Pencil className="size-4" />
                    </IconButton>
                    <IconButton label="Usuń wpis" onClick={() => remove(e)} className="hover:text-bad">
                      <Trash2 className="size-4" />
                    </IconButton>
                  </div>
                </div>
                {e.text && <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-ink-2">{e.text}</p>}
                {e.photos.length > 0 && (
                  <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {e.photos.map((p, i) => (
                      <button key={p} type="button" onClick={() => setPreview({ entry: e, index: i })} className="aspect-square overflow-hidden rounded-xl bg-chip" aria-label={`Powiększ zdjęcie ${i + 1}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={photoUrl(p)} alt="" loading="lazy" className="size-full object-cover transition-transform hover:scale-105" />
                      </button>
                    ))}
                  </div>
                )}
              </Card>
            </li>
          ))}
        </ol>
      )}

      {preview && (
        <Modal title={`${preview.entry.title} · ${preview.index + 1}/${preview.entry.photos.length}`} onClose={() => setPreview(null)} wide>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photoUrl(preview.entry.photos[preview.index])} alt="" className="mx-auto max-h-[70dvh] rounded-xl object-contain" />
          {preview.entry.photos.length > 1 && (
            <div className="mt-3 flex justify-center gap-2">
              <Button size="sm" onClick={() => setPreview({ ...preview, index: (preview.index - 1 + preview.entry.photos.length) % preview.entry.photos.length })}>← Poprzednie</Button>
              <Button size="sm" onClick={() => setPreview({ ...preview, index: (preview.index + 1) % preview.entry.photos.length })}>Następne →</Button>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
