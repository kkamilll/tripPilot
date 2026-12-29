/**
 * Koder animowanych GIF-ów (GIF89a) bez bibliotek, działa w przeglądarce i w Node.
 *
 * Każda klatka ma własną paletę 256 kolorów (median cut na próbce pikseli), opcjonalnie
 * dithering Floyda–Steinberga, który przy zdjęciach daje dużo lepsze przejścia tonalne,
 * i kompresję LZW zgodną ze specyfikacją GIF.
 */

export interface GifFrameOptions {
  /** Czas wyświetlania klatki w milisekundach (GIF zapisuje setne części sekundy). */
  delayMs: number;
  dither?: boolean;
}

export class GifEncoder {
  private parts: Uint8Array[] = [];
  private finished = false;
  private width: number;
  private height: number;

  constructor(width: number, height: number, loop = 0) {
    if (width < 1 || height < 1 || width > 65535 || height > 65535) throw new Error("Zły rozmiar GIF-a");
    this.width = width;
    this.height = height;
    const head = new ByteWriter();
    head.ascii("GIF89a");
    head.u16(width);
    head.u16(height);
    head.u8(0x70); // bez globalnej palety, 8 bitów na kanał
    head.u8(0);
    head.u8(0);
    // Rozszerzenie NETSCAPE2.0: zapętlenie (0 = bez końca).
    head.bytes([0x21, 0xff, 0x0b]);
    head.ascii("NETSCAPE2.0");
    head.bytes([0x03, 0x01]);
    head.u16(loop);
    head.u8(0);
    this.parts.push(head.done());
  }

  /** Klatka z pikseli RGBA (np. z getImageData) o rozmiarze width × height. */
  addFrame(rgba: Uint8ClampedArray | Uint8Array, opts: GifFrameOptions): void {
    if (this.finished) throw new Error("GIF jest już zamknięty");
    const n = this.width * this.height;
    if (rgba.length < n * 4) throw new Error("Za mało pikseli w klatce");
    const palette = medianCut(rgba, n, 256);
    const indices = mapPixels(rgba, this.width, this.height, palette, opts.dither !== false);

    const w = new ByteWriter();
    // Graphic Control Extension: czas klatki, bez przezroczystości, „nie usuwaj” poprzedniej.
    w.bytes([0x21, 0xf9, 0x04, 0x04]);
    w.u16(Math.max(2, Math.round(opts.delayMs / 10)));
    w.bytes([0x00, 0x00]);
    // Image Descriptor + lokalna paleta 256 kolorów.
    w.u8(0x2c);
    w.u16(0);
    w.u16(0);
    w.u16(this.width);
    w.u16(this.height);
    w.u8(0x80 | 0x07);
    const table = new Uint8Array(256 * 3);
    table.set(palette.subarray(0, Math.min(palette.length, 256 * 3)));
    w.bytes(table);
    w.u8(8);
    const data = lzw(indices, 8);
    for (let i = 0; i < data.length; i += 255) {
      const chunk = data.subarray(i, Math.min(i + 255, data.length));
      w.u8(chunk.length);
      w.bytes(chunk);
    }
    w.u8(0);
    this.parts.push(w.done());
  }

  /** Zamyka plik i zwraca jego części (do `new Blob(parts, { type: "image/gif" })`). */
  finish(): Uint8Array[] {
    if (!this.finished) {
      this.parts.push(Uint8Array.of(0x3b));
      this.finished = true;
    }
    return this.parts;
  }
}

class ByteWriter {
  private buf = new Uint8Array(1024);
  private len = 0;
  private ensure(extra: number) {
    if (this.len + extra <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.len + extra) size *= 2;
    const next = new Uint8Array(size);
    next.set(this.buf.subarray(0, this.len));
    this.buf = next;
  }
  u8(b: number) {
    this.ensure(1);
    this.buf[this.len++] = b & 0xff;
  }
  u16(v: number) {
    this.u8(v);
    this.u8(v >> 8);
  }
  bytes(b: ArrayLike<number>) {
    this.ensure(b.length);
    this.buf.set(b, this.len);
    this.len += b.length;
  }
  ascii(s: string) {
    for (let i = 0; i < s.length; i++) this.u8(s.charCodeAt(i));
  }
  done() {
    return this.buf.slice(0, this.len);
  }
}

// ---------- Paleta: median cut ----------

/** Paleta (RGB, kolejno po 3 bajty) dopasowana do kolorów klatki. */
export function medianCut(rgba: ArrayLike<number>, n: number, colors: number): Uint8Array {
  const step = Math.max(1, Math.floor(n / 40_000));
  const count = Math.ceil(n / step);
  const px = new Uint8Array(count * 3);
  let k = 0;
  for (let i = 0; i < n; i += step) {
    px[k++] = rgba[i * 4];
    px[k++] = rgba[i * 4 + 1];
    px[k++] = rgba[i * 4 + 2];
  }
  const total = k / 3;
  let idx = new Uint32Array(total);
  for (let i = 0; i < total; i++) idx[i] = i;

  type Box = { from: number; to: number; channel: number; range: number };
  const measure = (from: number, to: number): Box => {
    const min = [255, 255, 255];
    const max = [0, 0, 0];
    for (let i = from; i < to; i++) {
      const p = idx[i] * 3;
      for (let c = 0; c < 3; c++) {
        const v = px[p + c];
        if (v < min[c]) min[c] = v;
        if (v > max[c]) max[c] = v;
      }
    }
    // Ludzkie oko jest najczulsze na zieleń, najmniej na niebieski.
    const ranges = [(max[0] - min[0]) * 1.0, (max[1] - min[1]) * 1.2, (max[2] - min[2]) * 0.8];
    const channel = ranges[0] >= ranges[1] && ranges[0] >= ranges[2] ? 0 : ranges[1] >= ranges[2] ? 1 : 2;
    return { from, to, channel, range: ranges[channel] };
  };

  const boxes: Box[] = [measure(0, total)];
  while (boxes.length < colors) {
    let best = -1;
    let bestScore = 0;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      const score = b.range * Math.sqrt(b.to - b.from);
      if (b.to - b.from > 1 && score > bestScore) {
        best = i;
        bestScore = score;
      }
    }
    if (best < 0) break;
    const b = boxes[best];
    const sub = Array.from(idx.subarray(b.from, b.to)).sort((x, y) => px[x * 3 + b.channel] - px[y * 3 + b.channel]);
    idx.set(sub, b.from);
    const mid = b.from + (sub.length >> 1);
    boxes.splice(best, 1, measure(b.from, mid), measure(mid, b.to));
  }

  const out = new Uint8Array(colors * 3);
  boxes.forEach((b, i) => {
    let r = 0;
    let g = 0;
    let bl = 0;
    for (let j = b.from; j < b.to; j++) {
      const p = idx[j] * 3;
      r += px[p];
      g += px[p + 1];
      bl += px[p + 2];
    }
    const c = Math.max(1, b.to - b.from);
    out[i * 3] = Math.round(r / c);
    out[i * 3 + 1] = Math.round(g / c);
    out[i * 3 + 2] = Math.round(bl / c);
  });
  idx = new Uint32Array(0);
  return out.subarray(0, Math.max(1, boxes.length) * 3);
}

// ---------- Mapowanie pikseli na paletę ----------

function mapPixels(rgba: ArrayLike<number>, w: number, h: number, palette: Uint8Array, dither: boolean): Uint8Array {
  const size = palette.length / 3;
  const cache = new Int16Array(32768).fill(-1);
  const nearest = (r: number, g: number, b: number) => {
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    let hit = cache[key];
    if (hit >= 0) return hit;
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < size; i++) {
      const dr = palette[i * 3] - r;
      const dg = palette[i * 3 + 1] - g;
      const db = palette[i * 3 + 2] - b;
      const d = dr * dr * 2 + dg * dg * 4 + db * db * 3;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    hit = best;
    cache[key] = hit;
    return hit;
  };

  const out = new Uint8Array(w * h);
  if (!dither) {
    for (let i = 0; i < w * h; i++) out[i] = nearest(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
    return out;
  }
  // Floyd–Steinberg: błąd koloru przenosimy na sąsiednie, jeszcze nieprzetworzone piksele.
  let cur = new Float32Array((w + 2) * 3);
  let next = new Float32Array((w + 2) * 3);
  const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
  for (let y = 0; y < h; y++) {
    next.fill(0);
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const e = (x + 1) * 3;
      const r = clamp(rgba[i * 4] + cur[e]);
      const g = clamp(rgba[i * 4 + 1] + cur[e + 1]);
      const b = clamp(rgba[i * 4 + 2] + cur[e + 2]);
      const p = nearest(r | 0, g | 0, b | 0);
      out[i] = p;
      const er = r - palette[p * 3];
      const eg = g - palette[p * 3 + 1];
      const eb = b - palette[p * 3 + 2];
      cur[e + 3] += er * 0.4375;
      cur[e + 4] += eg * 0.4375;
      cur[e + 5] += eb * 0.4375;
      next[e - 3] += er * 0.1875;
      next[e - 2] += eg * 0.1875;
      next[e - 1] += eb * 0.1875;
      next[e] += er * 0.3125;
      next[e + 1] += eg * 0.3125;
      next[e + 2] += eb * 0.3125;
      next[e + 3] += er * 0.0625;
      next[e + 4] += eg * 0.0625;
      next[e + 5] += eb * 0.0625;
    }
    [cur, next] = [next, cur];
  }
  return out;
}

// ---------- Kompresja LZW (wariant GIF) ----------

export function lzw(indices: Uint8Array, minCodeSize: number): Uint8Array {
  const out = new ByteWriter();
  const clear = 1 << minCodeSize;
  const eoi = clear + 1;
  let codeSize = minCodeSize + 1;
  let next = eoi + 1;
  let table = new Map<number, number>();
  let cur = 0;
  let bits = 0;
  const emit = (code: number) => {
    cur |= code << bits;
    bits += codeSize;
    while (bits >= 8) {
      out.u8(cur & 0xff);
      cur >>>= 8;
      bits -= 8;
    }
  };

  emit(clear);
  if (!indices.length) {
    emit(eoi);
    if (bits > 0) out.u8(cur & 0xff);
    return out.done();
  }
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    const found = table.get(key);
    if (found !== undefined) {
      prefix = found;
      continue;
    }
    emit(prefix);
    if (next === 4096) {
      emit(clear);
      table = new Map();
      codeSize = minCodeSize + 1;
      next = eoi + 1;
    } else {
      if (next >= 1 << codeSize) codeSize++;
      table.set(key, next++);
    }
    prefix = k;
  }
  emit(prefix);
  emit(eoi);
  if (bits > 0) out.u8(cur & 0xff);
  return out.done();
}
