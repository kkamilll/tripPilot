/**
 * Mapa narysowana na <canvas>: kafelki OpenStreetMap + trasa i pinezki.
 * Używana do plakatu z trasą (PNG) i do animowanej mapy na początku filmu.
 *
 * Kafelki OSM mają nagłówek CORS, więc wczytane z crossOrigin="anonymous" nie „brudzą”
 * płótna i obraz da się zapisać. Atrybucja „© OpenStreetMap” jest zawsze dorysowywana.
 */

export interface LatLng {
  lat: number;
  lng: number;
}

const TILE = 256;
const TILE_URL = (z: number, x: number, y: number) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;

/** Współrzędne w pikselach „świata” na danym przybliżeniu (Web Mercator, jak w Leaflet). */
export function project(p: LatLng, z: number): { x: number; y: number } {
  const scale = TILE * 2 ** z;
  const lat = Math.max(-85.0511, Math.min(85.0511, p.lat));
  const s = Math.sin((lat * Math.PI) / 180);
  return {
    x: ((p.lng + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale,
  };
}

export interface MapView {
  z: number;
  /** Lewy górny róg widoku w pikselach świata. */
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Największe przybliżenie, przy którym wszystkie punkty mieszczą się w prostokącie z marginesem. */
export function fitView(points: LatLng[], width: number, height: number, pad: number, maxZoom = 16, fallback?: LatLng): MapView {
  const pts = points.length ? points : fallback ? [fallback] : [{ lat: 50, lng: 15 }];
  let z = points.length > 1 ? maxZoom : points.length === 1 || fallback ? 13 : 4;
  for (; z > 2; z--) {
    const xy = pts.map((p) => project(p, z));
    const w = Math.max(...xy.map((p) => p.x)) - Math.min(...xy.map((p) => p.x));
    const h = Math.max(...xy.map((p) => p.y)) - Math.min(...xy.map((p) => p.y));
    if (w <= width - pad * 2 && h <= height - pad * 2) break;
  }
  const xy = pts.map((p) => project(p, z));
  const cx = (Math.max(...xy.map((p) => p.x)) + Math.min(...xy.map((p) => p.x))) / 2;
  const cy = (Math.max(...xy.map((p) => p.y)) + Math.min(...xy.map((p) => p.y))) / 2;
  return { z, left: cx - width / 2, top: cy - height / 2, width, height };
}

/** Punkt na płótnie dla danego widoku. */
export function toCanvas(view: MapView, p: LatLng): { x: number; y: number } {
  const w = project(p, view.z);
  return { x: w.x - view.left, y: w.y - view.top };
}

function loadTile(z: number, x: number, y: number, timeoutMs: number): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    const timer = setTimeout(() => resolve(null), timeoutMs);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = TILE_URL(z, x, y);
  });
}

/**
 * Rysuje podkład mapy (kafelki) na płótnie. Zwraca liczbę kafelków, których nie udało się
 * wczytać (wtedy w ich miejscu zostaje jednolite tło).
 */
export async function drawTiles(ctx: CanvasRenderingContext2D, view: MapView, opts: { muted?: boolean } = {}): Promise<number> {
  const n = 2 ** view.z;
  const x0 = Math.floor(view.left / TILE);
  const y0 = Math.max(0, Math.floor(view.top / TILE));
  const x1 = Math.floor((view.left + view.width) / TILE);
  const y1 = Math.min(n - 1, Math.floor((view.top + view.height) / TILE));
  ctx.fillStyle = "#e8e4dc";
  ctx.fillRect(0, 0, view.width, view.height);

  const jobs: { x: number; y: number }[] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) jobs.push({ x, y });
  let failed = 0;
  // Najwyżej 6 pobrań naraz (tyle przeglądarka i tak otwiera do jednego serwera).
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const { x, y } = jobs[next++];
      const img = await loadTile(view.z, ((x % n) + n) % n, y, 15_000);
      if (img) ctx.drawImage(img, Math.round(x * TILE - view.left), Math.round(y * TILE - view.top), TILE, TILE);
      else failed++;
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, jobs.length) }, worker));

  if (opts.muted) {
    // Delikatnie przygaszone kolory, żeby trasa i pinezki były czytelne.
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.fillRect(0, 0, view.width, view.height);
  }
  return failed;
}

/** Wymagana atrybucja danych mapy. */
export function drawAttribution(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, family: string): void {
  const label = "© OpenStreetMap";
  ctx.save();
  ctx.font = `500 ${size}px ${family}`;
  const w = ctx.measureText(label).width + size;
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.fillRect(x - w, y - size * 1.6, w, size * 1.6);
  ctx.fillStyle = "#333";
  ctx.textBaseline = "middle";
  ctx.textAlign = "right";
  ctx.fillText(label, x - size / 2, y - size * 0.8);
  ctx.restore();
}

/** Linia trasy; `progress` 0–1 rysuje tylko jej początek (do animacji). */
export function drawRoute(ctx: CanvasRenderingContext2D, pts: { x: number; y: number }[], color: string, width: number, progress = 1): void {
  if (pts.length < 2 || progress <= 0) return;
  const lens = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y));
  const left = lens.reduce((s, l) => s + l, 0) * Math.min(1, progress);
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    let remaining = left;
    for (let i = 1; i < pts.length && remaining > 0; i++) {
      const l = lens[i - 1];
      if (l <= remaining) ctx.lineTo(pts[i].x, pts[i].y);
      else {
        const t = remaining / l;
        ctx.lineTo(pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t);
      }
      remaining -= l;
    }
  };
  path();
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.lineWidth = width + 4;
  ctx.stroke();
  path();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.restore();
}

/** Okrągła pinezka z numerem. */
export function drawPin(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, label: string, family: string): void {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = r * 0.6;
  ctx.shadowOffsetY = r * 0.15;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.lineWidth = Math.max(2, r * 0.22);
  ctx.strokeStyle = "#fff";
  ctx.stroke();
  if (label) {
    ctx.fillStyle = "#fff";
    ctx.font = `700 ${Math.round(r * (label.length > 2 ? 0.75 : 0.95))}px ${family}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x, y + r * 0.05);
  }
  ctx.restore();
}
