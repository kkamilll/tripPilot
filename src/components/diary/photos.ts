"use client";

/**
 * Zdjęcia pamiętnika po stronie przeglądarki: odczyt EXIF (data, GPS), zmniejszenie i wysłanie.
 * Zmniejszamy do 2560 px (JPEG 85%): szybciej i mniej miejsca, a przy okazji z pliku znikają
 * pozostałe dane EXIF (model aparatu itp.). Datę i GPS wysyłamy osobno, żeby ułożyć album
 * w czasie i pokazać zdjęcia na mapie wspomnień (widzi je tylko autor).
 */
import { api } from "@/hooks/api";
import { readExif } from "@/lib/media/exif";
import type { PhotoMeta } from "@/types/trip";

export const photoUrl = (name: string) => `/api/photos/${encodeURIComponent(name)}`;

export const ACCEPT = "image/jpeg,image/png,image/webp,image/gif";

async function shrink(file: File): Promise<Blob> {
  if (file.type === "image/gif" || !/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 2560 / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 1.5 * 1024 * 1024 && file.type !== "image/jpeg") return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file;
  }
}

export interface Uploaded {
  name: string;
  meta: PhotoMeta;
}

/** Wysyła zdjęcie (z EXIF odczytanym wcześniej albo tutaj) i zwraca jego nazwę na serwerze. */
export async function uploadPhoto(file: File, exif?: PhotoMeta): Promise<Uploaded> {
  const meta = exif ?? (await readExif(file));
  const body = new FormData();
  body.append("file", await shrink(file), "photo");
  if (meta.takenAt) body.append("takenAt", meta.takenAt);
  if (meta.lat !== null && meta.lng !== null) {
    body.append("lat", String(meta.lat));
    body.append("lng", String(meta.lng));
  }
  const r = await api<{ name: string }>("/api/diary/photos", { method: "POST", body });
  return { name: r.name, meta };
}

/** Moment zdjęcia do sortowania: data z EXIF albo data wpisu (zdjęcia bez EXIF zachowują kolejność). */
export function photoTime(meta: PhotoMeta | undefined, entryDate: string): string {
  return meta?.takenAt ?? `${entryDate}T12:00:00`;
}
