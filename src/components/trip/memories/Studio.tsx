"use client";

/**
 * Studio wspomnień: film (MP4/WebM), animowany GIF i plakat z mapą trasy (PNG),
 * wszystko liczone w przeglądarce ze zdjęć i miejsc podróży.
 */
import { CheckCheck, Clapperboard, Download, Film, ImageIcon, Loader2, Map as MapIcon, RotateCcw, Share2, Square, X } from "lucide-react";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { photoUrl } from "@/components/diary/photos";
import { memoryPlaces, memoryPosterInput, planPosterInput, slideshowInput, type TripMemories } from "@/components/trip/memories/data";
import { Badge, Button, Card, cx, Field, Progress, Segmented } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { download, fileSlug } from "@/lib/export";
import { renderPoster } from "@/lib/media/poster";
import { Cancelled, recordVideo, renderGif, videoSupport, type RecordProgress } from "@/lib/media/record";
import { pageFonts, Slideshow, type SlideshowOptions } from "@/lib/media/slideshow";
import { plural } from "@/lib/util";
import type { Trip } from "@/types/trip";

type Mode = "video" | "gif" | "poster";
type Aspect = "16:9" | "9:16" | "1:1" | "4:5";

const VIDEO_SIZE: Record<Exclude<Aspect, "4:5">, [number, number]> = { "16:9": [1280, 720], "9:16": [720, 1280], "1:1": [1080, 1080] };
const POSTER_SIZE: Record<Exclude<Aspect, "1:1">, [number, number]> = { "4:5": [1600, 2000], "16:9": [2400, 1350], "9:16": [1350, 2400] };
const MAX_VIDEO = 120;
const MAX_GIF = 40;

interface Result {
  blob: Blob;
  url: string;
  filename: string;
  kind: "video" | "image";
}

const sizeLabel = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export function Studio({ trip, mem }: { trip: Trip; mem: TripMemories }) {
  const toast = useToast();
  const [mode, setMode] = useState<Mode>(mem.photos.length ? "video" : "poster");
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [aspect, setAspect] = useState<Aspect>("16:9");
  const [perPhoto, setPerPhoto] = useState(3);
  const [gifPer, setGifPer] = useState(1.2);
  const [gifWidth, setGifWidth] = useState(480);
  const [captions, setCaptions] = useState(true);
  const [dayCards, setDayCards] = useState(true);
  const [mapIntro, setMapIntro] = useState(true);
  const [kenBurns, setKenBurns] = useState(true);
  const [crossfade, setCrossfade] = useState(true);
  const [posterAspect, setPosterAspect] = useState<Exclude<Aspect, "1:1">>("4:5");
  const [posterSource, setPosterSource] = useState<"plan" | "memories">("plan");
  const [busy, setBusy] = useState<{ label: string; value: number; waiting?: RecordProgress["waiting"] } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const abort = useRef<AbortController | null>(null);
  const support = useMemo(() => videoSupport(), []);

  const planStops = trip.days.reduce((s, d) => s + d.items.filter((i) => i.place).length, 0);
  const places = useMemo(() => memoryPlaces(mem), [mem]);
  const hasStops = planStops > 0 || places.length > 0;
  const limit = mode === "gif" ? MAX_GIF : MAX_VIDEO;
  const chosen = mem.photos.filter((p) => !excluded.has(p.name)).slice(0, limit);
  const chosenSet = useMemo(() => new Set(chosen.map((p) => p.name)), [chosen]);

  useEffect(() => {
    if (!planStops && places.length) setPosterSource("memories");
  }, [planStops, places.length]);
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => () => {
    if (result) URL.revokeObjectURL(result.url);
  }, [result]);

  const options = (W: number, H: number, gif: boolean): SlideshowOptions => ({
    width: W,
    height: H,
    perPhoto: gif ? gifPer : perPhoto,
    kenBurns: gif ? false : kenBurns,
    captions,
    dayCards,
    mapIntro: mapIntro && hasStops,
    transition: gif ? 0 : 0.7,
  });

  const estimate = useMemo(() => {
    if (!chosen.length) return 0;
    const [W, H] = aspect === "4:5" ? VIDEO_SIZE["16:9"] : VIDEO_SIZE[aspect];
    // Szacunek bez wczytywania zdjęć: sama oś czasu.
    const show = typeof document === "undefined" ? null : new Slideshow(slideshowInput(trip, mem, chosenSet), options(W, H, mode === "gif"), { body: "sans-serif", head: "sans-serif" });
    return show?.total ?? 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen.length, chosenSet, aspect, perPhoto, gifPer, captions, dayCards, mapIntro, mode, trip, mem]);

  function finish(blob: Blob, filename: string, kind: Result["kind"]) {
    setResult({ blob, url: URL.createObjectURL(blob), filename, kind });
  }

  async function run() {
    const c = canvas.current;
    if (!c) return;
    setResult(null);
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      const fonts = await pageFonts();
      const slug = fileSlug(trip.title);
      if (mode === "poster") {
        const [W, H] = POSTER_SIZE[posterAspect];
        c.width = W;
        c.height = H;
        setBusy({ label: "Pobieram mapę…", value: 0.3 });
        const input = posterSource === "plan" ? planPosterInput(trip) : memoryPosterInput(trip, mem);
        const failed = await renderPoster(c, input, fonts);
        if (failed) toast(`Nie wczytano ${plural(failed, ["fragmentu", "fragmentów", "fragmentów"])} mapy: sprawdź połączenie i spróbuj ponownie`);
        const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
        if (!blob) throw new Error("Nie udało się zapisać obrazu");
        finish(blob, `${slug}-mapa.png`, "image");
        return;
      }
      if (!chosen.length) return;
      const input = slideshowInput(trip, mem, chosenSet);
      if (mode === "gif") {
        const base = aspect === "4:5" ? "16:9" : aspect;
        const [vw, vh] = VIDEO_SIZE[base];
        const W = gifWidth;
        const H = Math.round((gifWidth * vh) / vw / 2) * 2;
        c.width = W;
        c.height = H;
        const show = new Slideshow(input, options(W, H, true), fonts);
        setBusy({ label: "Składam GIF-a…", value: 0 });
        const blob = await renderGif(show, c, { crossfade, dither: true }, (v) => setBusy({ label: "Składam GIF-a…", value: v }), ctrl.signal);
        finish(blob, `${slug}.gif`, "image");
        return;
      }
      const [W, H] = VIDEO_SIZE[aspect === "4:5" ? "16:9" : aspect];
      c.width = W;
      c.height = H;
      const show = new Slideshow(input, options(W, H, false), fonts);
      setBusy({ label: "Nagrywam film…", value: 0 });
      const { blob, ext } = await recordVideo(show, c, (p) => setBusy({ label: "Nagrywam film…", value: p.value, waiting: p.waiting }), ctrl.signal);
      finish(blob, `${slug}.${ext}`, "video");
    } catch (e) {
      if (!(e instanceof Cancelled)) toast(e instanceof Error ? e.message : "Nie udało się");
    } finally {
      setBusy(null);
      abort.current = null;
    }
  }

  async function share() {
    if (!result) return;
    const file = new File([result.blob], result.filename, { type: result.blob.type });
    try {
      await navigator.share({ files: [file], title: trip.title });
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast("Nie udało się udostępnić. Pobierz plik i wyślij go ręcznie.");
    }
  }
  const canShare = !!result && typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [new File([result.blob], result.filename, { type: result.blob.type })] });

  const toggle = (name: string) =>
    setExcluded((s) => {
      const n = new Set(s);
      if (n.has(name)) n.delete(name);
      else n.add(name);
      return n;
    });

  const modeOptions = [
    { value: "video" as const, label: <span className="inline-flex items-center gap-1"><Film className="size-3.5" /> Film</span> },
    { value: "gif" as const, label: <span className="inline-flex items-center gap-1"><ImageIcon className="size-3.5" /> GIF</span> },
    { value: "poster" as const, label: <span className="inline-flex items-center gap-1"><MapIcon className="size-3.5" /> Mapa trasy</span> },
  ];

  const needsPhotos = mode !== "poster";
  const disabled = !!busy || (needsPhotos ? !chosen.length : !hasStops) || (mode === "video" && !support);

  return (
    <div className="space-y-4">
      <Segmented value={mode} onChange={(m) => { setMode(m); setResult(null); }} options={modeOptions} />

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          {/* Podgląd: płótno, na którym powstaje film/GIF/plakat, albo gotowy wynik. */}
          <Card className="overflow-hidden">
            <div className="grid min-h-[240px] place-items-center bg-[#141412] p-3">
              {result ? (
                result.kind === "video" ? (
                  <video src={result.url} controls playsInline className="max-h-[60vh] max-w-full rounded-lg" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={result.url} alt="Gotowy obraz" className="max-h-[60vh] max-w-full rounded-lg" />
                )
              ) : null}
              <canvas ref={canvas} className={cx("max-h-[60vh] max-w-full rounded-lg", (!busy || result) && "hidden")} />
              {!busy && !result && (
                <div className="px-6 py-10 text-center text-sm text-white/70">
                  <Clapperboard className="mx-auto mb-2 size-7 opacity-70" />
                  {mode === "poster"
                    ? hasStops
                      ? "Plakat z trasą podróży na mapie, gotowy do wydruku albo na Instagram."
                      : "Dodaj miejsca do planu albo wspomnień, żeby narysować trasę."
                    : chosen.length
                      ? `${mode === "video" ? "Film" : "GIF"} z ${plural(chosen.length, ["zdjęcia", "zdjęć", "zdjęć"])}${estimate ? `, ok. ${Math.round(estimate)} s` : ""}.`
                      : "Najpierw dodaj zdjęcia do wspomnień z tej podróży."}
                </div>
              )}
            </div>
            {busy && (
              <div className="space-y-2 border-t border-line p-4" role="status">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="inline-flex items-center gap-2"><Loader2 className="size-4 animate-spin" /> {busy.label} {Math.round(busy.value * 100)}%</span>
                  {mode !== "poster" && <Button size="sm" variant="ghost" icon={<Square className="size-3.5" />} onClick={() => abort.current?.abort()}>Przerwij</Button>}
                </div>
                <Progress value={busy.value * 100} />
                {busy.waiting === "hidden" && <p className="text-xs text-warn">Nagrywanie wstrzymane: wróć do tej karty, żeby je dokończyć.</p>}
                {busy.waiting === "photos" && <p className="text-xs text-muted">Wczytuję kolejne zdjęcia…</p>}
                {mode === "video" && !busy.waiting && <p className="text-xs text-muted">Film nagrywa się na żywo, więc trwa tyle, ile sam film. Zostań na tej karcie.</p>}
              </div>
            )}
            {result && (
              <div className="flex flex-wrap items-center gap-2 border-t border-line p-4">
                <Button variant="primary" icon={<Download className="size-4" />} onClick={() => download(result.blob, result.filename)}>Pobierz</Button>
                {canShare && <Button icon={<Share2 className="size-4" />} onClick={() => void share()}>Udostępnij</Button>}
                <Button variant="ghost" icon={<RotateCcw className="size-4" />} onClick={() => setResult(null)}>Zmień ustawienia</Button>
                <span className="ml-auto text-xs text-muted">{result.filename} · {sizeLabel(result.blob.size)}</span>
              </div>
            )}
          </Card>

          {needsPhotos && mem.photos.length > 0 && (
            <Card className="p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">
                  Zdjęcia: {chosen.length} z {mem.photos.length}
                  {mem.photos.length - excluded.size > limit && <Badge tone="warn" className="ml-2">{mode === "gif" ? "GIF" : "Film"}: najwyżej {limit}</Badge>}
                </p>
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" icon={<CheckCheck className="size-3.5" />} onClick={() => setExcluded(new Set())}>Wszystkie</Button>
                  <Button size="sm" variant="ghost" icon={<X className="size-3.5" />} onClick={() => setExcluded(new Set(mem.photos.map((p) => p.name)))}>Żadne</Button>
                </div>
              </div>
              <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-8">
                {mem.photos.map((p) => {
                  const on = chosenSet.has(p.name);
                  return (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() => toggle(p.name)}
                      aria-pressed={on}
                      className={cx("relative aspect-square overflow-hidden rounded-lg ring-2 transition", on ? "ring-brand" : "opacity-40 ring-transparent grayscale")}
                      title={p.entry.title || p.entry.date}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={photoUrl(p.name)} alt="" loading="lazy" className="size-full object-cover" />
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-muted">Kolejność jak w albumie: dzień po dniu, w ramach wpisu tak, jak ułożysz zdjęcia w edycji wpisu.</p>
            </Card>
          )}
        </div>

        <Card className="h-fit space-y-4 p-4">
          {mode === "poster" ? (
            <>
              <Field label="Trasa" group>
                <Segmented
                  value={posterSource}
                  onChange={setPosterSource}
                  options={[
                    { value: "plan" as const, label: `Z planu (${planStops})` },
                    { value: "memories" as const, label: `Ze wspomnień (${places.length})` },
                  ]}
                />
              </Field>
              <Field label="Format" group>
                <Segmented
                  value={posterAspect}
                  onChange={setPosterAspect}
                  options={[
                    { value: "4:5" as const, label: "4:5 pion" },
                    { value: "16:9" as const, label: "16:9 poziom" },
                    { value: "9:16" as const, label: "9:16 relacja" },
                  ]}
                />
              </Field>
              <p className="text-xs text-muted">Każdy dzień ma swój kolor, a miejsca są ponumerowane w kolejności z planu. Plik PNG w wysokiej rozdzielczości nadaje się do druku.</p>
            </>
          ) : (
            <>
              <Field label="Format" group>
                <Segmented
                  value={aspect === "4:5" ? "16:9" : aspect}
                  onChange={setAspect}
                  options={[
                    { value: "16:9" as const, label: "16:9" },
                    { value: "9:16" as const, label: "9:16 Reels" },
                    { value: "1:1" as const, label: "1:1" },
                  ]}
                />
              </Field>
              {mode === "video" ? (
                <Field label="Czas jednego zdjęcia" group>
                  <Segmented value={perPhoto} onChange={setPerPhoto} options={[2, 3, 4, 5].map((s) => ({ value: s, label: `${s} s` }))} />
                </Field>
              ) : (
                <>
                  <Field label="Czas jednego zdjęcia" group>
                    <Segmented value={gifPer} onChange={setGifPer} options={[0.7, 1.2, 2].map((s) => ({ value: s, label: `${String(s).replace(".", ",")} s` }))} />
                  </Field>
                  <Field label="Szerokość" group>
                    <Segmented value={gifWidth} onChange={setGifWidth} options={[360, 480, 640].map((w) => ({ value: w, label: `${w} px` }))} />
                  </Field>
                </>
              )}
              <div className="space-y-2 text-sm">
                <Check label="Podpisy (tytuł wpisu, miejsce, data)" checked={captions} onChange={setCaptions} />
                <Check label="Plansze z numerem i tematem dnia" checked={dayCards} onChange={setDayCards} />
                <Check label="Animowana mapa trasy na początku" checked={mapIntro && hasStops} disabled={!hasStops} onChange={setMapIntro} />
                {mode === "video" && <Check label="Płynny ruch kamery po zdjęciach" checked={kenBurns} onChange={setKenBurns} />}
                {mode === "gif" && <Check label="Przenikanie między zdjęciami (większy plik)" checked={crossfade} onChange={setCrossfade} />}
              </div>
              {mode === "video" && (
                <p className="text-xs text-muted">
                  {support ? `Zapis jako ${support.ext.toUpperCase()}${support.ext === "webm" ? " (ta przeglądarka nie nagrywa MP4; Chrome, Edge i Safari zapisują MP4)" : ""}. Bez muzyki.` : "Ta przeglądarka nie potrafi nagrywać wideo. Użyj Chrome, Edge, Firefoksa albo Safari."}
                </p>
              )}
            </>
          )}
          <Button variant="primary" className="w-full" disabled={disabled} onClick={() => void run()} icon={busy ? <Loader2 className="size-4 animate-spin" /> : mode === "video" ? <Film className="size-4" /> : mode === "gif" ? <ImageIcon className="size-4" /> : <MapIcon className="size-4" />}>
            {mode === "video" ? "Nagraj film" : mode === "gif" ? "Zrób GIF-a" : "Narysuj plakat"}
          </Button>
        </Card>
      </div>
    </div>
  );
}

function Check({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={cx("flex cursor-pointer items-start gap-2", disabled && "cursor-not-allowed opacity-50")}>
      <input type="checkbox" className="mt-0.5" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}
