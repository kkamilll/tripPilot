import type { NextRequest } from "next/server";
import { allowAttempt } from "@/server/auth";
import { fail, ok, readBody, requireUser } from "@/server/guard";
import { cleanPhotoMeta, MAX_PHOTO_BYTES, savePhoto } from "@/server/diary";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Wysłanie zdjęcia do pamiętnika: pole „file” oraz opcjonalnie „takenAt”, „lat”, „lng” (z EXIF).
 * Zwraca nazwę do dodania we wpisie.
 */
export async function POST(req: NextRequest) {
  const auth = requireUser(req, true);
  if ("error" in auth) return auth.error;
  if (!allowAttempt(`photo|${auth.user.id}`, 1000, 60 * 60_000)) return fail(429, "Za dużo zdjęć naraz. Spróbuj później.");
  const raw = await readBody(req, MAX_PHOTO_BYTES + 64 * 1024);
  if (!raw) return fail(413, "Zdjęcie jest za duże (maks. 12 MB)");
  let file: FormDataEntryValue | null;
  let form: FormData;
  try {
    form = await new Response(raw, { headers: { "content-type": req.headers.get("content-type") ?? "" } }).formData();
    file = form.get("file");
  } catch {
    return fail(400, "Niepoprawny formularz");
  }
  if (!file || typeof file === "string") return fail(400, "Nie wybrano zdjęcia");
  const meta = cleanPhotoMeta({ takenAt: form.get("takenAt"), lat: form.get("lat"), lng: form.get("lng") });
  const r = savePhoto(auth.user.id, new Uint8Array(await file.arrayBuffer()), meta);
  return r.ok ? ok({ name: r.name }) : fail(415, r.error);
}
