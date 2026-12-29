import type { NextRequest } from "next/server";
import { allowAttempt } from "@/server/auth";
import { fail, ok, requireUser } from "@/server/guard";
import { forecast } from "@/server/external";
import { isDate, num } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Prognoza (Open-Meteo): ?lat=&lng=&from=RRRR-MM-DD&to=RRRR-MM-DD. */
export async function GET(req: NextRequest) {
  const auth = requireUser(req);
  if ("error" in auth) return auth.error;
  if (!allowAttempt(`weather|${auth.user.id}`, 60, 60_000)) return fail(429, "Za dużo zapytań. Odczekaj chwilę.");
  const p = req.nextUrl.searchParams;
  const lat = num(p.get("lat"), -90, 90, NaN);
  const lng = num(p.get("lng"), -180, 180, NaN);
  const from = p.get("from");
  const to = p.get("to");
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !isDate(from) || !isDate(to)) return fail(400, "Niepoprawne parametry");
  try {
    return ok({ days: await forecast(lat, lng, from, to) });
  } catch {
    return fail(503, "Prognoza jest chwilowo niedostępna");
  }
}
