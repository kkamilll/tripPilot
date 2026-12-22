import type { NextRequest } from "next/server";
import { fail, ok, readBody, requireUser, validId } from "@/server/guard";
import { MAX_PHOTO_BYTES, savePhoto } from "@/server/photos";
import { access } from "@/server/trips";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Wysłanie zdjęcia do dziennika podróży (pole formularza „file”). */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const auth = requireUser(req, true);
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;
  if (!validId(id) || !access(id, auth.user.id)) return fail(403, "Brak dostępu do tej podróży");
  const raw = await readBody(req, MAX_PHOTO_BYTES + 64 * 1024);
  if (!raw) return fail(413, "Zdjęcie jest za duże (maks. 10 MB)");
  let file: FormDataEntryValue | null;
  try {
    const form = new Response(raw, { headers: { "content-type": req.headers.get("content-type") ?? "" } });
    file = (await form.formData()).get("file");
  } catch {
    return fail(400, "Niepoprawny formularz");
  }
  if (!file || typeof file === "string") return fail(400, "Nie wybrano zdjęcia");
  if (file.size > MAX_PHOTO_BYTES) return fail(413, "Zdjęcie jest za duże (maks. 10 MB)");
  const r = savePhoto(id, auth.user.id, new Uint8Array(await file.arrayBuffer()));
  return r.ok ? ok({ name: r.name }) : fail(415, r.error);
}
