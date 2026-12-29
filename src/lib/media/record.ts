/**
 * Nagrywanie pokazu slajdów do pliku wideo w przeglądarce (MediaRecorder + canvas.captureStream).
 *
 * Najpierw próbujemy MP4 (H.264): odtwarza się wszędzie i da się wrzucić na Instagram czy WhatsApp.
 * Przeglądarki bez MP4 w MediaRecorder (np. Firefox) nagrywają WebM.
 * Nagranie trwa tyle, ile film. Gdy karta jest ukryta, nagrywanie czeka (przeglądarka i tak
 * wstrzymuje wtedy rysowanie), a gdy kolejne zdjęcie nie jest jeszcze wczytane, też czeka,
 * zamiast nagrywać zacięcie.
 */
import type { Slideshow } from "@/lib/media/slideshow";
import { GifEncoder } from "@/lib/media/gif";

const MIME_TYPES = [
  "video/mp4;codecs=avc1.640028",
  "video/mp4;codecs=avc1.42E01F",
  "video/mp4",
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
];

export function videoSupport(): { mime: string; ext: "mp4" | "webm" } | null {
  if (typeof window === "undefined" || typeof MediaRecorder === "undefined") return null;
  if (typeof HTMLCanvasElement.prototype.captureStream !== "function") return null;
  const mime = MIME_TYPES.find((m) => MediaRecorder.isTypeSupported(m));
  if (!mime) return null;
  return { mime, ext: mime.startsWith("video/mp4") ? "mp4" : "webm" };
}

export class Cancelled extends Error {
  constructor() {
    super("Przerwano");
  }
}

export interface RecordProgress {
  /** 0–1 */
  value: number;
  /** Czeka na wczytanie zdjęć albo na powrót do karty. */
  waiting: "photos" | "hidden" | null;
}

export async function recordVideo(
  show: Slideshow,
  canvas: HTMLCanvasElement,
  onProgress: (p: RecordProgress) => void,
  signal: AbortSignal
): Promise<{ blob: Blob; ext: "mp4" | "webm" }> {
  const support = videoSupport();
  if (!support) throw new Error("Ta przeglądarka nie potrafi nagrywać wideo. Użyj Chrome, Edge, Firefoksa albo Safari 14.1+.");
  const ctx = canvas.getContext("2d")!;
  const fps = 30;
  const pixels = canvas.width * canvas.height;

  onProgress({ value: 0, waiting: "photos" });
  await show.prepareRange(0, 8);
  if (signal.aborted) throw new Cancelled();
  show.drawAt(ctx, 0);

  const stream = canvas.captureStream(fps);
  const rec = new MediaRecorder(stream, { mimeType: support.mime, videoBitsPerSecond: Math.round(Math.min(12e6, Math.max(3e6, pixels * fps * 0.12))) });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((resolve, reject) => {
    rec.onstop = () => resolve();
    rec.onerror = (e) => reject((e as unknown as { error?: Error }).error ?? new Error("Błąd nagrywania"));
  });

  let elapsed = 0;
  let last = performance.now();
  let waiting: RecordProgress["waiting"] = null;
  let loading = false;

  const setWaiting = (w: RecordProgress["waiting"]) => {
    if (w === waiting) return;
    if (w && rec.state === "recording") rec.pause();
    if (!w && rec.state === "paused") rec.resume();
    waiting = w;
    last = performance.now();
    onProgress({ value: elapsed / show.total, waiting });
  };
  const onVisibility = () => setWaiting(document.visibilityState === "hidden" ? "hidden" : show.readyAt(elapsed) ? null : "photos");
  document.addEventListener("visibilitychange", onVisibility);

  rec.start(1000);
  try {
    await new Promise<void>((resolve, reject) => {
      const tick = () => {
        if (signal.aborted) return reject(new Cancelled());
        const now = performance.now();
        if (!waiting) elapsed += Math.min(100, now - last) / 1000;
        last = now;
        if (elapsed >= show.total) {
          show.drawAt(ctx, show.total);
          return resolve();
        }
        // Zdjęcia na najbliższe sekundy wczytujemy w tle.
        if (!loading) {
          loading = true;
          void show.prepareRange(elapsed, 6).finally(() => (loading = false));
        }
        if (document.visibilityState === "hidden") setWaiting("hidden");
        else if (!show.readyAt(elapsed)) setWaiting("photos");
        else setWaiting(null);
        if (!waiting) {
          show.drawAt(ctx, elapsed);
          onProgress({ value: elapsed / show.total, waiting: null });
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    // Ostatnia klatka chwilę na ekranie, żeby film nie urywał się w pół przejścia.
    await new Promise((r) => setTimeout(r, 300));
    rec.stop();
    await stopped;
  } catch (e) {
    if (rec.state !== "inactive") rec.stop();
    throw e;
  } finally {
    document.removeEventListener("visibilitychange", onVisibility);
    stream.getTracks().forEach((t) => t.stop());
    show.releaseAll();
  }
  const type = support.mime.split(";")[0];
  return { blob: new Blob(chunks, { type }), ext: support.ext };
}

/** GIF z pokazu slajdów: klatki liczone po kolei (nie w czasie rzeczywistym). */
export async function renderGif(
  show: Slideshow,
  canvas: HTMLCanvasElement,
  opts: { crossfade: boolean; dither: boolean },
  onProgress: (value: number) => void,
  signal: AbortSignal
): Promise<Blob> {
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const frames = show.gifFrames(opts.crossfade);
  const enc = new GifEncoder(canvas.width, canvas.height);
  try {
    for (const [n, f] of frames.entries()) {
      if (signal.aborted) throw new Cancelled();
      const i = show.sceneIndexForGif(f.T);
      await show.prepareScene(i);
      if (f.from !== undefined) await show.prepareScene(f.from);
      show.drawGifFrame(ctx, f);
      enc.addFrame(ctx.getImageData(0, 0, canvas.width, canvas.height).data, { delayMs: f.delayMs, dither: opts.dither });
      // Zwalniamy pamięć po scenach, które już są w GIF-ie.
      for (let k = 0; k < (f.from ?? i); k++) show.scenes[k].release?.();
      onProgress((n + 1) / frames.length);
      // Oddajemy na chwilę wątek, żeby strona nie „zamarzła”.
      await new Promise((r) => setTimeout(r, 0));
    }
  } finally {
    show.releaseAll();
  }
  return new Blob(enc.finish() as BlobPart[], { type: "image/gif" });
}
