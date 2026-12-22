import type { NextRequest } from "next/server";
import { fail, ok, readJson, requireUser, validId } from "@/server/guard";
import { deleteOrLeave, getTrip, saveTrip } from "@/server/trips";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = requireUser(req);
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;
  const t = validId(id) ? getTrip(id, auth.user.id) : null;
  return t ? ok(t) : fail(404, "Nie ma takiej podróży");
}

/** Zapis podróży: { trip, baseRev }. baseRev = wersja, którą klient ostatnio widział. */
export async function PUT(req: NextRequest, ctx: Ctx) {
  const auth = requireUser(req, true);
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;
  if (!validId(id)) return fail(400, "Niepoprawne id");
  const body = await readJson(req);
  if ("error" in body) return body.error;
  const o = (body.data ?? {}) as { trip?: unknown; baseRev?: unknown };
  const baseRev = typeof o.baseRev === "number" && Number.isInteger(o.baseRev) ? o.baseRev : undefined;
  const r = saveTrip(o.trip, id, auth.user.id, baseRev);
  if (r.ok) return ok({ trip: r.trip, rev: r.rev });
  return fail(r.status, r.error, r.current ? { current: r.current } : undefined);
}

/** Właściciel: usuwa podróż. Współpracownik: opuszcza ją. */
export async function DELETE(req: NextRequest, ctx: Ctx) {
  const auth = requireUser(req, true);
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;
  if (!validId(id)) return fail(400, "Niepoprawne id");
  const r = deleteOrLeave(id, auth.user.id);
  // Brak podróży w bazie (np. nigdy nie zapisana) to też sukces: klient i tak jej już nie ma.
  return ok({ result: r ?? "missing" });
}
