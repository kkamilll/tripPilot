/**
 * Pokaz slajdów z podróży rysowany na <canvas>: plansza tytułowa, animowana mapa trasy,
 * plansze dni, zdjęcia (efekt Kena Burnsa, podpisy) i podsumowanie.
 *
 * Ta sama oś czasu służy do nagrania filmu (w czasie rzeczywistym, MediaRecorder)
 * i do złożenia GIF-a (wybrane klatki).
 */
import { drawAttribution, drawPin, drawRoute, drawTiles, fitView, toCanvas, type LatLng } from "@/lib/media/map";

export interface SlidePhoto {
  url: string;
  caption: string;
  sub: string;
}

export interface SlideDay {
  /** „Dzień 2 · wtorek, 15 grudnia” */
  label: string;
  title: string;
  color: string;
  photos: SlidePhoto[];
}

export interface MapStop extends LatLng {
  color: string;
  label: string;
}

export interface SlideshowInput {
  title: string;
  subtitle: string;
  days: SlideDay[];
  /** Miejsca w kolejności odwiedzania (do animowanej mapy). */
  stops: MapStop[];
  mapCenter: LatLng | null;
  outro: string;
}

export interface SlideshowOptions {
  width: number;
  height: number;
  /** Sekundy na jedno zdjęcie. */
  perPhoto: number;
  kenBurns: boolean;
  captions: boolean;
  dayCards: boolean;
  mapIntro: boolean;
  /** Długość przenikania między scenami (s); 0 = cięcie. */
  transition: number;
}

export interface Fonts {
  body: string;
  head: string;
}

/** Czcionki strony (next/font nadaje im własne nazwy, więc czytamy je ze stylów). */
export async function pageFonts(): Promise<Fonts> {
  const root = getComputedStyle(document.documentElement);
  const body = root.getPropertyValue("--font-body").trim() || "system-ui, sans-serif";
  const head = root.getPropertyValue("--font-head").trim() || body;
  try {
    await Promise.all([document.fonts.load(`600 40px ${head}`, "Ąę"), document.fonts.load(`400 20px ${body}`, "Ąę"), document.fonts.load(`700 20px ${body}`, "Ąę")]);
  } catch {
    // brak czcionki: canvas użyje zastępczej
  }
  return { body: `${body}, system-ui, sans-serif`, head: `${head}, system-ui, sans-serif` };
}

interface Scene {
  duration: number;
  /** Ile klatek ta scena dostaje w GIF-ie (zdjęcie = 1, mapa = kilka). */
  gifFrames: number;
  prepare?: () => Promise<void>;
  release?: () => void;
  ready?: () => boolean;
  draw: (ctx: CanvasRenderingContext2D, t: number) => void;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (t: number) => 1 - (1 - clamp01(t)) ** 3;

// ---------- Rysowanie ----------

function ellipsize(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > max) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

/** Tekst zawinięty do szerokości, najwyżej `lines` linii. */
function wrap(ctx: CanvasRenderingContext2D, text: string, max: number, lines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width <= max || !cur) cur = next;
    else {
      out.push(cur);
      cur = w;
    }
  }
  if (cur) out.push(cur);
  if (out.length > lines) {
    const kept = out.slice(0, lines);
    kept[lines - 1] = ellipsize(ctx, `${kept[lines - 1]} ${out.slice(lines).join(" ")}`, max);
    return kept;
  }
  return out;
}

interface Picture {
  img: HTMLCanvasElement;
  /** Rozmyte tło, gdy proporcje zdjęcia mocno różnią się od filmu (np. pionowe w poziomym). */
  backdrop: HTMLCanvasElement | null;
}

/** Wczytuje zdjęcie i od razu zmniejsza je do rozmiaru potrzebnego w filmie (mniej pamięci). */
async function loadPicture(url: string, W: number, H: number): Promise<Picture> {
  const res = await fetch(url, { cache: "force-cache" });
  if (!res.ok) throw new Error(`Nie udało się wczytać zdjęcia (${res.status})`);
  const bmp = await createImageBitmap(await res.blob(), { imageOrientation: "from-image" });
  try {
    const iw = bmp.width;
    const ih = bmp.height;
    const ratio = iw / ih / (W / H);
    const contain = ratio > 1.45 || ratio < 1 / 1.45;
    // Zapas 15% na przybliżanie i przesuwanie (efekt Kena Burnsa).
    const s = (contain ? Math.min(W / iw, H / ih) * 0.94 : Math.max(W / iw, H / ih)) * 1.15;
    const img = document.createElement("canvas");
    img.width = Math.max(1, Math.round(iw * s));
    img.height = Math.max(1, Math.round(ih * s));
    const c = img.getContext("2d")!;
    c.imageSmoothingQuality = "high";
    c.drawImage(bmp, 0, 0, img.width, img.height);
    let backdrop: HTMLCanvasElement | null = null;
    if (contain) {
      // Zmniejszenie do kilkudziesięciu pikseli i powiększenie przy rysowaniu = rozmycie (działa wszędzie).
      backdrop = document.createElement("canvas");
      const bs = Math.max(W / iw, H / ih) / 24;
      backdrop.width = Math.max(1, Math.round(iw * bs));
      backdrop.height = Math.max(1, Math.round(ih * bs));
      backdrop.getContext("2d")!.drawImage(bmp, 0, 0, backdrop.width, backdrop.height);
    }
    return { img, backdrop };
  } finally {
    bmp.close();
  }
}

function drawCover(ctx: CanvasRenderingContext2D, src: CanvasImageSource & { width: number; height: number }, W: number, H: number, zoom = 1, fx = 0.5, fy = 0.5) {
  const s = Math.max(W / src.width, H / src.height) * zoom;
  const w = src.width * s;
  const h = src.height * s;
  ctx.drawImage(src, -(w - W) * fx, -(h - H) * fy, w, h);
}

function drawPicture(ctx: CanvasRenderingContext2D, p: Picture, W: number, H: number, progress: number, motion: number, kenBurns: boolean) {
  const zoomIn = motion % 2 === 0;
  const k = kenBurns ? progress : 0.5;
  if (p.backdrop) {
    ctx.imageSmoothingQuality = "high";
    drawCover(ctx, p.backdrop, W, H, 1.1);
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fillRect(0, 0, W, H);
    const z = (1 / 1.15) * (kenBurns ? (zoomIn ? 1 + 0.05 * k : 1.05 - 0.05 * k) : 1);
    const w = p.img.width * z;
    const h = p.img.height * z;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = Math.min(W, H) * 0.04;
    ctx.drawImage(p.img, (W - w) / 2, (H - h) / 2, w, h);
    ctx.restore();
    return;
  }
  // Pełny kadr: powolne przybliżenie albo oddalenie z przesunięciem w zmiennym kierunku.
  const zoom = kenBurns ? (zoomIn ? 1 + 0.12 * k : 1.12 - 0.12 * k) : 1.06;
  const dirs = [
    [0.3, 0.6],
    [0.7, 0.4],
    [0.5, 0.3],
    [0.4, 0.7],
  ][motion % 4];
  const fx = kenBurns ? dirs[0] + (0.5 - dirs[0]) * k : 0.5;
  const fy = kenBurns ? dirs[1] + (0.5 - dirs[1]) * k : 0.5;
  drawCover(ctx, p.img, W, H, zoom, fx, fy);
}

function shade(ctx: CanvasRenderingContext2D, W: number, H: number, from: number, alpha: number) {
  const g = ctx.createLinearGradient(0, H * from, 0, H);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, `rgba(0,0,0,${alpha})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, H * from, W, H * (1 - from));
}

// ---------- Oś czasu ----------

export class Slideshow {
  readonly scenes: Scene[];
  readonly starts: number[];
  readonly total: number;
  readonly photoCount: number;
  private opts: SlideshowOptions;

  constructor(input: SlideshowInput, opts: SlideshowOptions, fonts: Fonts) {
    this.opts = opts;
    const { width: W, height: H } = opts;
    const u = Math.min(W, H) / 100;
    const scenes: Scene[] = [];
    const firstPhoto = input.days.flatMap((d) => d.photos)[0];

    // Plansza tytułowa na tle pierwszego zdjęcia.
    {
      let pic: Picture | null = null;
      scenes.push({
        duration: 3,
        gifFrames: 1,
        prepare: async () => {
          if (firstPhoto && !pic) pic = await loadPicture(firstPhoto.url, W, H).catch(() => null);
        },
        release: () => (pic = null),
        ready: () => !firstPhoto || !!pic,
        draw: (ctx, t) => {
          if (pic) drawPicture(ctx, pic, W, H, t / 3, 1, opts.kenBurns);
          else {
            const g = ctx.createLinearGradient(0, 0, W, H);
            g.addColorStop(0, "#0e6b63");
            g.addColorStop(1, "#073b37");
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, W, H);
          }
          ctx.fillStyle = "rgba(0,0,0,0.38)";
          ctx.fillRect(0, 0, W, H);
          shade(ctx, W, H, 0.35, 0.55);
          const a = ease(t / 0.8);
          ctx.save();
          ctx.globalAlpha = a;
          ctx.translate(0, (1 - a) * u * 3);
          ctx.fillStyle = "#fff";
          ctx.textAlign = "center";
          ctx.textBaseline = "alphabetic";
          ctx.font = `600 ${Math.round(u * 9)}px ${fonts.head}`;
          const lines = wrap(ctx, input.title, W * 0.86, 2);
          const lh = u * 10;
          const top = H / 2 - ((lines.length - 1) * lh) / 2;
          lines.forEach((l, i) => ctx.fillText(l, W / 2, top + i * lh));
          ctx.font = `500 ${Math.round(u * 3.6)}px ${fonts.body}`;
          ctx.globalAlpha = a * 0.92;
          ctx.fillText(ellipsize(ctx, input.subtitle, W * 0.86), W / 2, top + (lines.length - 1) * lh + u * 7.5);
          ctx.restore();
        },
      });
    }

    // Animowana mapa: trasa rysuje się punkt po punkcie.
    if (opts.mapIntro && input.stops.length) {
      let base: HTMLCanvasElement | null = null;
      let pts: { x: number; y: number }[] = [];
      const dur = Math.min(7, 3 + input.stops.length * 0.25);
      scenes.push({
        duration: dur,
        gifFrames: 6,
        prepare: async () => {
          if (base) return;
          const c = document.createElement("canvas");
          c.width = W;
          c.height = H;
          const view = fitView(input.stops, W, H, u * 14, 16, input.mapCenter ?? undefined);
          await drawTiles(c.getContext("2d")!, view, { muted: true });
          pts = input.stops.map((s) => toCanvas(view, s));
          base = c;
        },
        release: () => (base = null),
        ready: () => !!base,
        draw: (ctx, t) => {
          if (base) ctx.drawImage(base, 0, 0);
          const p = clamp01((t - 0.4) / Math.max(1, dur - 1.4));
          drawRoute(ctx, pts, "#0e6b63", Math.max(3, u * 0.9), p);
          const shown = pts.length <= 1 ? (p > 0 ? pts.length : 0) : Math.floor(p * (pts.length - 1) + 1e-6) + 1;
          const r = Math.max(9, u * (pts.length > 25 ? 1.8 : 2.4));
          for (let i = 0; i < shown; i++) drawPin(ctx, pts[i].x, pts[i].y, r, input.stops[i].color, input.stops[i].label, fonts.body);
          // Nazwa celu w rogu.
          ctx.save();
          ctx.font = `600 ${Math.round(u * 4.2)}px ${fonts.head}`;
          const label = ellipsize(ctx, input.title, W * 0.8);
          const w = ctx.measureText(label).width + u * 5;
          ctx.fillStyle = "rgba(255,255,255,0.92)";
          ctx.beginPath();
          ctx.roundRect(u * 4, u * 4, w, u * 8, u * 4);
          ctx.fill();
          ctx.fillStyle = "#1c1b19";
          ctx.textBaseline = "middle";
          ctx.fillText(label, u * 6.5, u * 8.2);
          ctx.restore();
          drawAttribution(ctx, W - u, H - u, Math.max(10, Math.round(u * 1.6)), fonts.body);
        },
      });
    }

    let motion = 0;
    let photoCount = 0;
    const multiDay = input.days.length > 1;
    for (const day of input.days) {
      if (opts.dayCards && multiDay) {
        scenes.push({
          duration: 2,
          gifFrames: 1,
          draw: (ctx, t) => {
            const g = ctx.createLinearGradient(0, 0, W, H);
            g.addColorStop(0, day.color);
            g.addColorStop(1, "#141412");
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, W, H);
            const a = ease(t / 0.6);
            ctx.save();
            ctx.globalAlpha = a;
            ctx.translate((1 - a) * -u * 4, 0);
            ctx.fillStyle = "#fff";
            ctx.textBaseline = "alphabetic";
            const x = W * 0.08;
            ctx.font = `600 ${Math.round(u * 3.4)}px ${fonts.body}`;
            ctx.globalAlpha = a * 0.85;
            ctx.fillText(ellipsize(ctx, day.label.toUpperCase(), W * 0.84), x, H / 2 - u * 5);
            ctx.globalAlpha = a;
            ctx.font = `600 ${Math.round(u * 7.5)}px ${fonts.head}`;
            wrap(ctx, day.title || day.label, W * 0.84, 2).forEach((l, i) => ctx.fillText(l, x, H / 2 + u * 4 + i * u * 8.5));
            ctx.restore();
          },
        });
      }
      for (const ph of day.photos) {
        let pic: Picture | null = null;
        let failed = false;
        const m = motion++;
        photoCount++;
        scenes.push({
          duration: opts.perPhoto,
          gifFrames: 1,
          prepare: async () => {
            if (pic || failed) return;
            try {
              pic = await loadPicture(ph.url, W, H);
            } catch {
              failed = true;
            }
          },
          release: () => (pic = null),
          ready: () => !!pic || failed,
          draw: (ctx, t) => {
            if (pic) drawPicture(ctx, pic, W, H, t / opts.perPhoto, m, opts.kenBurns);
            else {
              ctx.fillStyle = "#1b1a19";
              ctx.fillRect(0, 0, W, H);
            }
            if (opts.captions && (ph.caption || ph.sub)) {
              shade(ctx, W, H, 0.6, 0.62);
              const a = ease((t - 0.2) / 0.7);
              ctx.save();
              ctx.globalAlpha = a;
              ctx.fillStyle = "#fff";
              ctx.textBaseline = "alphabetic";
              const x = W * 0.06;
              let y = H - u * 7;
              if (ph.sub) {
                ctx.font = `500 ${Math.round(u * 3)}px ${fonts.body}`;
                ctx.globalAlpha = a * 0.85;
                ctx.fillText(ellipsize(ctx, ph.sub, W * 0.88), x, y);
                y -= u * 5;
              }
              if (ph.caption) {
                ctx.globalAlpha = a;
                ctx.font = `600 ${Math.round(u * 5)}px ${fonts.head}`;
                ctx.fillText(ellipsize(ctx, ph.caption, W * 0.88), x, y);
              }
              ctx.restore();
            }
          },
        });
      }
    }

    // Podsumowanie.
    scenes.push({
      duration: 3,
      gifFrames: 1,
      draw: (ctx, t) => {
        ctx.fillStyle = "#141412";
        ctx.fillRect(0, 0, W, H);
        const a = ease(t / 0.8);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.fillStyle = "#fff";
        ctx.textAlign = "center";
        ctx.textBaseline = "alphabetic";
        ctx.font = `600 ${Math.round(u * 7)}px ${fonts.head}`;
        const lines = wrap(ctx, input.title, W * 0.86, 2);
        lines.forEach((l, i) => ctx.fillText(l, W / 2, H / 2 - u * 4 + i * u * 8));
        ctx.font = `500 ${Math.round(u * 3.4)}px ${fonts.body}`;
        ctx.globalAlpha = a * 0.85;
        ctx.fillText(ellipsize(ctx, input.outro, W * 0.86), W / 2, H / 2 + u * 4 + (lines.length - 1) * u * 8);
        ctx.font = `600 ${Math.round(u * 2.4)}px ${fonts.body}`;
        ctx.globalAlpha = a * 0.55;
        ctx.fillText("TripPilot", W / 2, H - u * 6);
        ctx.restore();
      },
    });

    this.scenes = scenes;
    this.photoCount = photoCount;
    const starts: number[] = [];
    let at = 0;
    scenes.forEach((s, i) => {
      if (i > 0) at -= this.overlap(i);
      starts.push(at);
      at += s.duration;
    });
    this.starts = starts;
    this.total = at;
  }

  /** Przenikanie między sceną i-1 a i (nie dłuższe niż połowa krótszej sceny). */
  private overlap(i: number): number {
    if (i <= 0) return 0;
    return Math.min(this.opts.transition, this.scenes[i - 1].duration / 2, this.scenes[i].duration / 2);
  }

  /** Indeksy scen widocznych w chwili T (najwyżej dwie podczas przenikania). */
  private activeAt(T: number): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.scenes.length; i++) {
      if (T >= this.starts[i] && T < this.starts[i] + this.scenes[i].duration) out.push(i);
      if (this.starts[i] > T) break;
    }
    if (!out.length) out.push(T <= 0 ? 0 : this.scenes.length - 1);
    return out;
  }

  /** Wczytuje zdjęcia scen zaczynających się w ciągu `ahead` sekund i zwalnia pamięć po minionych. */
  async prepareRange(T: number, ahead: number): Promise<void> {
    const jobs: Promise<void>[] = [];
    this.scenes.forEach((s, i) => {
      const start = this.starts[i];
      const end = start + s.duration;
      if (end < T - 1) s.release?.();
      else if (start <= T + ahead) jobs.push(s.prepare?.() ?? Promise.resolve());
    });
    await Promise.all(jobs);
  }

  readyAt(T: number): boolean {
    return this.activeAt(T).every((i) => this.scenes[i].ready?.() ?? true);
  }

  drawAt(ctx: CanvasRenderingContext2D, T: number): void {
    const { width: W, height: H } = this.opts;
    const active = this.activeAt(Math.min(T, this.total - 1e-3));
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    for (const [k, i] of active.entries()) {
      const t = Math.max(0, T - this.starts[i]);
      ctx.save();
      if (k > 0) ctx.globalAlpha = clamp01(t / Math.max(0.01, this.overlap(i)));
      // Wszystko w scenie rysujemy na pół-przezroczystej warstwie przez globalAlpha.
      this.drawScene(ctx, i, t);
      ctx.restore();
    }
    ctx.restore();
  }

  private drawScene(ctx: CanvasRenderingContext2D, i: number, t: number) {
    const alpha = ctx.globalAlpha;
    if (alpha >= 0.999) return this.scenes[i].draw(ctx, t);
    // Scena rysuje z własnym globalAlpha, więc przenikanie robimy przez osobne płótno.
    const { width: W, height: H } = this.opts;
    const layer = this.layer ?? (this.layer = Object.assign(document.createElement("canvas"), { width: W, height: H }));
    const lc = layer.getContext("2d")!;
    lc.setTransform(1, 0, 0, 1, 0, 0);
    lc.globalAlpha = 1;
    lc.clearRect(0, 0, W, H);
    this.scenes[i].draw(lc, t);
    ctx.drawImage(layer, 0, 0);
  }
  private layer: HTMLCanvasElement | null = null;

  /**
   * Klatki do GIF-a: dla każdej sceny jedna (albo kilka dla mapy) z czasem wyświetlania,
   * plus opcjonalnie 2 klatki przenikania między scenami.
   */
  gifFrames(crossfade: boolean): { T: number; from?: number; alpha?: number; delayMs: number }[] {
    const out: { T: number; from?: number; alpha?: number; delayMs: number }[] = [];
    this.scenes.forEach((s, i) => {
      const start = this.starts[i];
      if (crossfade && i > 0) {
        for (const a of [1 / 3, 2 / 3]) out.push({ T: start + s.duration / 2, from: i - 1, alpha: a, delayMs: 90 });
      }
      if (s.gifFrames <= 1) out.push({ T: start + s.duration / 2, delayMs: Math.round(s.duration * 1000) });
      else {
        for (let f = 0; f < s.gifFrames; f++) {
          const last = f === s.gifFrames - 1;
          out.push({ T: start + 0.4 + ((s.duration - 1.4) * f) / (s.gifFrames - 1), delayMs: last ? 1800 : 350 });
        }
      }
    });
    return out;
  }

  /** Klatka GIF-a: scena w chwili T, ewentualnie nałożona na poprzednią (przenikanie). */
  drawGifFrame(ctx: CanvasRenderingContext2D, f: { T: number; from?: number; alpha?: number }): void {
    const i = this.sceneIndexAt(f.T);
    const local = f.T - this.starts[i];
    ctx.save();
    ctx.globalAlpha = 1;
    if (f.from !== undefined) {
      const prev = this.scenes[f.from];
      prev.draw(ctx, prev.gifFrames > 1 ? prev.duration - 1 : prev.duration / 2);
      ctx.globalAlpha = f.alpha ?? 1;
      this.drawScene(ctx, i, local);
    } else this.scenes[i].draw(ctx, local);
    ctx.restore();
  }

  private sceneIndexAt(T: number): number {
    let best = 0;
    this.scenes.forEach((s, i) => {
      if (this.starts[i] <= T && T < this.starts[i] + s.duration) best = i;
    });
    return best;
  }

  async prepareScene(i: number): Promise<void> {
    await this.scenes[i].prepare?.();
  }

  releaseAll(): void {
    for (const s of this.scenes) s.release?.();
  }

  sceneIndexForGif(T: number): number {
    return this.sceneIndexAt(T);
  }
}
