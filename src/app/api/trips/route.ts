import type { NextRequest } from "next/server";
import { fail, ok, readJson, sameOrigin } from "@/server/guard";
import { deleteAllTrips, listTrips, saveTrip } from "@/server/trips";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Wszystkie podróże. */
export async function GET() {
  return ok({ trips: listTrips() });
}

/** Zapis wielu podróży naraz (przeniesienie z przeglądarki, import kopii). */
export async function POST(req: NextRequest) {
  const body = await readJson(req);
  if ("error" in body) return body.error;
  const list = (body.data as { trips?: unknown })?.trips;
  if (!Array.isArray(list)) return fail(400, "Brak listy podróży");
  const saved = list.slice(0, 500).map((t) => saveTrip(t)).filter(Boolean);
  return ok({ saved: saved.length });
}

/** Usunięcie wszystkich podróży z bazy. */
export async function DELETE(req: NextRequest) {
  if (!sameOrigin(req)) return fail(403, "Niedozwolone pochodzenie żądania");
  deleteAllTrips();
  return ok({ deleted: true });
}
