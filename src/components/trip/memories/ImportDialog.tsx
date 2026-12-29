"use client";

/**
 * Import zdjęć z wyjazdu: wybierasz wszystkie zdjęcia naraz, a TripPilot dzieli je na dni
 * według daty zrobienia (EXIF) i tworzy po jednym wpisie na dzień. Zdjęcia bez daty trafiają
 * do wybranego dnia.
 */
import { CheckCircle2, ImagePlus, Loader2 } from "lucide-react";
import React, { useMemo, useState } from "react";
import { ACCEPT, uploadPhoto } from "@/components/diary/photos";
import { Button, Field, Modal, Progress } from "@/components/ui";
import { api, errorMessage } from "@/hooks/api";
import { readExif, type PhotoExif } from "@/lib/media/exif";
import { formatDay, plural, todayIso } from "@/lib/util";
import { LIMITS } from "@/lib/validate";
import type { DiaryEntry, PhotoMeta, Trip } from "@/types/trip";

interface Picked {
  file: File;
  exif: PhotoExif;
}

const MAX_FILES = 500;

export function ImportDialog({ trip, onDone, onClose }: { trip: Trip; onDone: (entries: DiaryEntry[], meta: Record<string, PhotoMeta>) => void; onClose: () => void }) {
  const [picked, setPicked] = useState<Picked[] | null>(null);
  const [reading, setReading] = useState(false);
  const [fallback, setFallback] = useState(() => {
    const t = todayIso();
    return t >= trip.startDate && t <= trip.endDate ? t : trip.startDate;
  });
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failed, setFailed] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [finished, setFinished] = useState<{ entries: number; photos: number } | null>(null);

  async function pick(files: FileList | null) {
    if (!files?.length) return;
    setReading(true);
    setError("");
    const list = Array.from(files).filter((f) => ACCEPT.split(",").includes(f.type)).slice(0, MAX_FILES);
    if (files.length > list.length) setError(files.length > MAX_FILES ? `Naraz można dodać najwyżej ${MAX_FILES} zdjęć.` : "Pominięto pliki, które nie są zdjęciami JPG, PNG, WebP ani GIF.");
    const out: Picked[] = [];
    for (const file of list) out.push({ file, exif: await readExif(file) });
    setPicked(out);
    setReading(false);
  }

  /** Zdjęcia pogrupowane po dniach, w kolejności zrobienia. */
  const groups = useMemo(() => {
    const map = new Map<string, Picked[]>();
    for (const p of picked ?? []) {
      const date = p.exif.takenAt?.slice(0, 10) ?? fallback;
      (map.get(date) ?? map.set(date, []).get(date)!).push(p);
    }
    // Zdjęcia bez daty na końcu dnia; porównanie zwykłe (localeCompare stawia „~” przed cyframi).
    const key = (p: Picked) => p.exif.takenAt ?? "9999";
    for (const list of map.values()) list.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : a.file.name.localeCompare(b.file.name)));
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [picked, fallback]);

  const noDate = (picked ?? []).filter((p) => !p.exif.takenAt).length;
  const withGps = (picked ?? []).filter((p) => p.exif.lat !== null).length;
  const outside = groups.filter(([d]) => d < trip.startDate || d > trip.endDate).reduce((s, [, l]) => s + l.length, 0);

  async function run() {
    if (!picked?.length) return;
    const total = picked.length;
    setProgress({ done: 0, total });
    setFailed([]);
    setError("");
    const created: DiaryEntry[] = [];
    const meta: Record<string, PhotoMeta> = {};
    let done = 0;
    try {
      for (const [date, list] of groups) {
        const names: string[] = [];
        // Po 3 zdjęcia naraz: szybciej, a serwer nie dostaje setek żądań jednocześnie.
        for (let i = 0; i < list.length; i += 3) {
          const part = list.slice(i, i + 3);
          const res = await Promise.all(
            part.map((p) =>
              uploadPhoto(p.file, p.exif).then(
                (u) => u,
                (e) => {
                  setFailed((f) => [...f, `${p.file.name}: ${errorMessage(e)}`]);
                  return null;
                }
              )
            )
          );
          for (const u of res) {
            if (!u) continue;
            names.push(u.name);
            meta[u.name] = u.meta;
          }
          done += part.length;
          setProgress({ done, total });
        }
        // Bez tytułu: temat dnia jest w nagłówku albumu i na planszy dnia w filmie.
        for (let i = 0; i < names.length; i += LIMITS.photosPerEntry) {
          const photos = names.slice(i, i + LIMITS.photosPerEntry);
          const r = await api<{ entry: DiaryEntry }>("/api/diary", { method: "POST", json: { date, title: "", text: "", place: null, mood: 0, tripId: trip.id, photos } });
          created.push(r.entry);
        }
      }
      setFinished({ entries: created.length, photos: Object.keys(meta).length });
      onDone(created, meta);
    } catch (e) {
      setError(errorMessage(e));
      if (created.length) onDone(created, meta);
    } finally {
      setProgress(null);
    }
  }

  const busy = !!progress;

  return (
    <Modal
      title="Dodaj zdjęcia z wyjazdu"
      onClose={() => !busy && onClose()}
      wide
      footer={
        finished ? (
          <Button variant="primary" onClick={onClose}>Gotowe</Button>
        ) : (
          <>
            <Button onClick={onClose} disabled={busy}>Anuluj</Button>
            <Button variant="primary" disabled={!picked?.length || busy} onClick={() => void run()} icon={busy ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}>
              {busy ? "Wysyłanie…" : picked?.length ? `Dodaj ${plural(picked.length, ["zdjęcie", "zdjęcia", "zdjęć"])}` : "Dodaj"}
            </Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        {finished ? (
          <div className="flex items-start gap-3 rounded-2xl bg-ok/10 p-4 text-sm">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-ok" />
            <p>
              Dodano {plural(finished.photos, ["zdjęcie", "zdjęcia", "zdjęć"])} w {plural(finished.entries, ["wpisie", "wpisach", "wpisach"])}. Do każdego dnia możesz teraz dopisać, jak było.
            </p>
          </div>
        ) : !picked ? (
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-line-strong px-6 py-10 text-center text-sm text-muted hover:border-brand hover:text-brand">
            {reading ? <Loader2 className="size-7 animate-spin" /> : <ImagePlus className="size-7" />}
            <span className="font-medium text-ink">{reading ? "Czytam daty zdjęć…" : "Wybierz zdjęcia z wyjazdu"}</span>
            <span>Możesz zaznaczyć wszystkie naraz (do {MAX_FILES}). Podzielimy je na dni według daty zrobienia.</span>
            <input type="file" accept={ACCEPT} multiple className="sr-only" disabled={reading} onChange={(e) => void pick(e.target.files)} />
          </label>
        ) : (
          <>
            <ul className="divide-y divide-line rounded-2xl border border-line">
              {groups.map(([date, list]) => {
                const idx = trip.days.findIndex((d) => d.date === date);
                return (
                  <li key={date} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                    <span>
                      {idx >= 0 ? <strong className="font-medium">Dzień {idx + 1}: </strong> : null}
                      {formatDay(date, true)}
                      {idx < 0 && <span className="ml-2 text-xs normal-case text-warn">poza datami podróży</span>}
                    </span>
                    <span className="shrink-0 tabular-nums text-muted">{plural(list.length, ["zdjęcie", "zdjęcia", "zdjęć"])}</span>
                  </li>
                );
              })}
            </ul>
            {noDate > 0 && (
              <Field label={`${plural(noDate, ["zdjęcie nie ma", "zdjęcia nie mają", "zdjęć nie ma"])} daty zrobienia: dodaj do dnia`}>
                <select className="field" value={fallback} onChange={(e) => setFallback(e.target.value)} disabled={busy}>
                  {trip.days.map((d, i) => (
                    <option key={d.date} value={d.date}>Dzień {i + 1}: {formatDay(d.date)}</option>
                  ))}
                </select>
              </Field>
            )}
            <p className="text-xs text-muted">
              {withGps > 0 ? `Lokalizację GPS ma ${plural(withGps, ["zdjęcie", "zdjęcia", "zdjęć"])}: pokażemy je na mapie wspomnień. ` : "Zdjęcia nie mają lokalizacji GPS: miejsce możesz dopisać we wpisie. "}
              {outside > 0 && `${plural(outside, ["zdjęcie jest", "zdjęcia są", "zdjęć jest"])} spoza dat podróży: trafią do albumu w osobnej części.`}
            </p>
            {!busy && (
              <button type="button" className="text-xs font-medium text-brand-ink hover:underline" onClick={() => setPicked(null)}>
                Wybierz inne zdjęcia
              </button>
            )}
          </>
        )}
        {progress && (
          <div role="status" className="space-y-1.5">
            <Progress value={(progress.done / progress.total) * 100} />
            <p className="text-xs text-muted">Wysłano {progress.done} z {progress.total}. Nie zamykaj tej karty.</p>
          </div>
        )}
        {failed.length > 0 && (
          <details className="rounded-xl bg-warn/10 px-3 py-2 text-xs text-warn">
            <summary className="cursor-pointer font-medium">Nie udało się dodać {plural(failed.length, ["zdjęcia", "zdjęć", "zdjęć"])}</summary>
            <ul className="mt-1 list-disc pl-4">{failed.slice(0, 30).map((f) => <li key={f}>{f}</li>)}</ul>
          </details>
        )}
        {error && <p role="alert" className="rounded-xl bg-bad/10 px-3 py-2 text-sm text-bad">{error}</p>}
      </div>
    </Modal>
  );
}
