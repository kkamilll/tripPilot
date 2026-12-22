import type { NextRequest } from "next/server";
import { fail, ok, readJson, requireUser } from "@/server/guard";
import { deleteAllForUser, importTrips, listTrips } from "@/server/trips";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Podróże zalogowanego użytkownika (własne i udostępnione) + informacje o dostępie. */
export async function GET(req: NextRequest) {
  const auth = requireUser(req);
  if ("error" in auth) return auth.error;
  return ok(listTrips(auth.user.id));
}

/** Zapis wielu podróży naraz (przeniesienie z przeglądarki, import kopii). */
export async function POST(req: NextRequest) {
  const auth = requireUser(req, true);
  if ("error" in auth) return auth.error;
  const body = await readJson(req);
  if ("error" in body) return body.error;
  const list = (body.data as { trips?: unknown })?.trips;
  if (!Array.isArray(list)) return fail(400, "Brak listy podróży");
  return ok({ saved: importTrips(list.slice(0, 500), auth.user.id) });
}

/** Usuwa wszystkie własne podróże i wypisuje użytkownika z cudzych. */
export async function DELETE(req: NextRequest) {
  const auth = requireUser(req, true);
  if ("error" in auth) return auth.error;
  deleteAllForUser(auth.user.id);
  return ok({ deleted: true });
}
