"use client";

/**
 * Zdjęcia pamiętnika po stronie przeglądarki: odczyt EXIF (data, GPS), zmniejszenie i wysłanie.
 * Zmniejszamy do 2560 px (JPEG 85%): szybciej i mniej miejsca. JPG i WebP zawsze zapisujemy
 * od nowa, bo tak z pliku znikają dane EXIF (GPS, model aparatu itp.). Datę i GPS wysyłamy osobno, żeby ułożyć album
 * w czasie i pokazać zdjęcia na mapie wspomnień (widzi je tylko autor).
 */
import { demoPhotoUrl } from "@/demo/backend";
import { api } from "@/hooks/api";
import { readExif } from "@/lib/media/exif";
import type { PhotoMeta } from "@/types/trip";

export const photoUrl = (name: string) => (process.env.NEXT_PUBLIC_DEMO === "1" ? demoPhotoUrl(name) : `/api/photos/${encodeURIComponent(name)}`);

export const ACCEPT = "image/jpeg,image/png,image/webp,image/gif";

async function shrink(file: File): Promise<Blob> {
  if (file.type === "image/gif" || !/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 2560 / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 1.5 * 1024 * 1024 && file.type === "image/png") return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    if (blob && (blob.size < file.size || file.type !== "image/png")) return blob;
    if (file.type === "image/png") return file;
  } catch {
    if (file.type === "image/png") return file;
  }
  throw new Error("Nie udało się odczytać zdjęcia");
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
