/**
 * Plakat z mapą podróży (PNG): podkład OpenStreetMap, trasa każdego dnia w jego kolorze,
 * ponumerowane miejsca i pasek z tytułem, datami, statystykami i legendą dni.
 */
import { drawAttribution, drawPin, drawRoute, drawTiles, fitView, toCanvas, type LatLng } from "@/lib/media/map";
import type { Fonts } from "@/lib/media/slideshow";

export interface PosterDay {
  label: string;
  color: string;
  stops: LatLng[];
}

export interface PosterInput {
  title: string;
  subtitle: string;
  stats: string[];
  days: PosterDay[];
  center: LatLng | null;
}

function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > max) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

/** Rysuje plakat na płótnie o zadanym rozmiarze. Zwraca liczbę niewczytanych kafelków mapy. */
export async function renderPoster(canvas: HTMLCanvasElement, input: PosterInput, fonts: Fonts): Promise<number> {
  const W = canvas.width;
  const H = canvas.height;
  const u = Math.min(W, H) / 100;
  const ctx = canvas.getContext("2d")!;
  const legend = input.days.filter((d) => d.stops.length).slice(0, 10);
  const band = Math.round(u * (legend.length > 1 ? 30 : 24));
  const mapH = H - band;

  const all = input.days.flatMap((d) => d.stops);
  const view = fitView(all, W, mapH, u * 10, 16, input.center ?? undefined);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, mapH);
  ctx.clip();
  const failed = await drawTiles(ctx, { ...view, height: mapH }, { muted: true });

  for (const d of input.days) drawRoute(ctx, d.stops.map((s) => toCanvas(view, s)), d.color, Math.max(3, u * 0.8));
  const r = Math.max(10, u * (all.length > 40 ? 1.6 : 2.2));
  for (const d of input.days) d.stops.forEach((s, i) => {
    const p = toCanvas(view, s);
    drawPin(ctx, p.x, p.y, r, d.color, String(i + 1), fonts.body);
  });
  drawAttribution(ctx, W - u, mapH - u, Math.max(11, Math.round(u * 1.5)), fonts.body);
  ctx.restore();

  // Pasek z opisem.
  ctx.fillStyle = "#fbfaf7";
  ctx.fillRect(0, mapH, W, band);
  ctx.fillStyle = "#e4e0d8";
  ctx.fillRect(0, mapH, W, Math.max(1, u * 0.2));
  const x = u * 6;
  const maxW = W - u * 12;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#1c1b19";
  ctx.font = `600 ${Math.round(u * 6.2)}px ${fonts.head}`;
  ctx.fillText(fit(ctx, input.title, maxW), x, mapH + u * 9.5);
  ctx.fillStyle = "#6e695f";
  ctx.font = `500 ${Math.round(u * 2.9)}px ${fonts.body}`;
  ctx.fillText(fit(ctx, input.subtitle, maxW), x, mapH + u * 14.5);
  ctx.fillStyle = "#3d3a35";
  ctx.font = `600 ${Math.round(u * 2.7)}px ${fonts.body}`;
  ctx.fillText(fit(ctx, input.stats.join("   ·   "), maxW), x, mapH + u * 19.5);

  if (legend.length > 1) {
    let lx = x;
    let ly = mapH + u * 25;
    ctx.font = `500 ${Math.round(u * 2.3)}px ${fonts.body}`;
    for (const d of legend) {
      const w = ctx.measureText(d.label).width + u * 4.5;
      if (lx + w > W - u * 6) {
        if (ly > mapH + band - u * 6) break;
        lx = x;
        ly += u * 3.6;
      }
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.arc(lx + u * 1.1, ly - u * 0.8, u * 1.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#3d3a35";
      ctx.fillText(d.label, lx + u * 3, ly);
      lx += w + u * 2;
    }
  }
  ctx.fillStyle = "#9c968b";
  ctx.font = `600 ${Math.round(u * 2.2)}px ${fonts.body}`;
  ctx.textAlign = "right";
  ctx.fillText("TripPilot", W - u * 6, mapH + u * 9.5);
  ctx.textAlign = "left";
  return failed;
}
