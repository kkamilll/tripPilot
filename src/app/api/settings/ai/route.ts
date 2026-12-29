import type { NextRequest } from "next/server";
import { isAdmin } from "@/server/auth";
import { fail, ok, readJson, requireUser } from "@/server/guard";
import { aiStatus, cleanKey, setGeminiKey, testKey } from "@/server/gemini";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Czy AI działa (bez ujawniania klucza) i czy użytkownik może go zmienić. */
export async function GET(req: NextRequest) {
  const auth = requireUser(req);
  if ("error" in auth) return auth.error;
  return ok({ ...aiStatus(), canEdit: isAdmin(auth.user.id) });
}

/** Administrator zapisuje klucz Gemini (najpierw jest sprawdzany). */
export async function PUT(req: NextRequest) {
  const auth = requireUser(req, true);
  if ("error" in auth) return auth.error;
  if (!isAdmin(auth.user.id)) return fail(403, "Klucz AI może ustawić tylko administrator (pierwsze konto)");
  const body = await readJson(req);
  if ("error" in body) return body.error;
  const key = cleanKey((body.data as { key?: unknown })?.key);
  if (key.length < 20) return fail(400, "To nie wygląda na klucz Gemini");
  const test = await testKey(key);
  if (!test.ok) return fail(400, test.error);
  setGeminiKey(key);
  return ok(aiStatus());
}

export async function DELETE(req: NextRequest) {
  const auth = requireUser(req, true);
  if ("error" in auth) return auth.error;
  if (!isAdmin(auth.user.id)) return fail(403, "Klucz AI może zmienić tylko administrator");
  setGeminiKey(null);
  return ok(aiStatus());
}
