/**
 * Odczyt daty zrobienia i współrzędnych GPS z nagłówka EXIF zdjęcia JPEG (bez bibliotek).
 *
 * Czytamy tylko początek pliku (segment APP1 jest na początku). Przeglądarka zmniejsza zdjęcia
 * przed wysłaniem i przy okazji usuwa z nich EXIF, więc te dane trzeba odczytać wcześniej.
 * Służą tylko do ułożenia zdjęć w czasie i pokazania ich na mapie wspomnień.
 */

export interface PhotoExif {
  /** "RRRR-MM-DDTHH:MM:SS" w czasie lokalnym aparatu (bez strefy). */
  takenAt: string | null;
  lat: number | null;
  lng: number | null;
}

const EMPTY: PhotoExif = { takenAt: null, lat: null, lng: null };

/** Parsuje EXIF z bajtów początku pliku JPEG. Nigdy nie rzuca: przy błędzie zwraca puste pola. */
export function parseExif(buf: ArrayBuffer): PhotoExif {
  try {
    return parse(new DataView(buf));
  } catch {
    return { ...EMPTY };
  }
}

function parse(v: DataView): PhotoExif {
  if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return { ...EMPTY };
  let off = 2;
  while (off + 4 <= v.byteLength) {
    if (v.getUint8(off) !== 0xff) return { ...EMPTY };
    const marker = v.getUint8(off + 1);
    // Markery bez długości (wypełnienie, RSTn) i koniec nagłówka.
    if (marker === 0xff) {
      off++;
      continue;
    }
    if (marker === 0xda || marker === 0xd9) break;
    const len = v.getUint16(off + 2);
    if (len < 2) break;
    if (marker === 0xe1 && off + 10 <= v.byteLength && v.getUint32(off + 4) === 0x45786966 /* "Exif" */ && v.getUint16(off + 8) === 0) {
      return readTiff(v, off + 10, Math.min(v.byteLength, off + 2 + len));
    }
    off += 2 + len;
  }
  return { ...EMPTY };
}

function readTiff(v: DataView, start: number, end: number): PhotoExif {
  const order = v.getUint16(start);
  if (order !== 0x4949 && order !== 0x4d4d) return { ...EMPTY };
  const le = order === 0x4949;
  const u16 = (o: number) => v.getUint16(o, le);
  const u32 = (o: number) => v.getUint32(o, le);
  if (u16(start + 2) !== 42) return { ...EMPTY };

  type Entry = { type: number; count: number; valueOff: number };
  const ifd = (rel: number): Map<number, Entry> => {
    const out = new Map<number, Entry>();
    const at = start + rel;
    if (rel <= 0 || at + 2 > end) return out;
    const n = u16(at);
    for (let i = 0; i < n && i < 500; i++) {
      const e = at + 2 + i * 12;
      if (e + 12 > end) break;
      const type = u16(e + 2);
      const count = u32(e + 4);
      const size = ({ 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 } as Record<number, number>)[type] ?? 0;
      // Wartości do 4 bajtów są w samym wpisie, dłuższe pod wskazanym przesunięciem.
      const valueOff = size * count <= 4 ? e + 8 : start + u32(e + 8);
      out.set(u16(e), { type, count, valueOff });
    }
    return out;
  };

  const ascii = (e?: Entry) => {
    if (!e || e.type !== 2 || e.valueOff + e.count > end) return "";
    let s = "";
    for (let i = 0; i < e.count; i++) {
      const c = v.getUint8(e.valueOff + i);
      if (!c) break;
      s += String.fromCharCode(c);
    }
    return s;
  };
  const rationals = (e?: Entry): number[] => {
    if (!e || e.type !== 5 || e.valueOff + e.count * 8 > end) return [];
    return Array.from({ length: e.count }, (_, i) => {
      const d = u32(e.valueOff + i * 8 + 4);
      return d ? u32(e.valueOff + i * 8) / d : NaN;
    });
  };
  const pointer = (e?: Entry) => (e && (e.type === 4 || e.type === 13) ? u32(e.valueOff) : 0);

  const ifd0 = ifd(u32(start + 4));
  const exifIfd = ifd(pointer(ifd0.get(0x8769)));
  const gps = ifd(pointer(ifd0.get(0x8825)));

  // Data: najpierw moment zrobienia zdjęcia, potem data cyfryzacji, na końcu data zmiany pliku.
  const rawDate = ascii(exifIfd.get(0x9003)) || ascii(exifIfd.get(0x9004)) || ascii(ifd0.get(0x0132));
  const m = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(rawDate);
  let takenAt: string | null = null;
  if (m && m[1] !== "0000") {
    const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`;
    if (!isNaN(Date.parse(iso))) takenAt = iso;
  }

  const coord = (ref: string, parts: number[], limit: number) => {
    if (parts.length < 3 || parts.some((p) => !Number.isFinite(p))) return null;
    const val = parts[0] + parts[1] / 60 + parts[2] / 3600;
    const signed = ref === "S" || ref === "W" ? -val : val;
    return Math.abs(signed) <= limit ? Math.round(signed * 1e6) / 1e6 : null;
  };
  let lat = coord(ascii(gps.get(1)).trim(), rationals(gps.get(2)), 90);
  let lng = coord(ascii(gps.get(3)).trim(), rationals(gps.get(4)), 180);
  // 0,0 to zwykle brak sygnału GPS, a nie Zatoka Gwinejska.
  if (lat === null || lng === null || (lat === 0 && lng === 0)) lat = lng = null;

  return { takenAt, lat, lng };
}

/** EXIF z pliku wybranego przez użytkownika (czyta najwyżej pierwsze 256 KB). */
export async function readExif(file: Blob): Promise<PhotoExif> {
  if (file.type && file.type !== "image/jpeg") return { ...EMPTY };
  try {
    return parseExif(await file.slice(0, 256 * 1024).arrayBuffer());
  } catch {
    return { ...EMPTY };
  }
}
