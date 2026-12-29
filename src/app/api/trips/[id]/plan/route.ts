import type { NextRequest } from "next/server";
import { allowAttempt } from "@/server/auth";
import { fail, ok, readJson, requireUser, validId } from "@/server/guard";
import { AiError } from "@/server/gemini";
import { MAX_DAYS_PER_CALL, planDays } from "@/server/planner";
import { getTrip } from "@/server/trips";
import { isDate } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Plan AI dla wybranych dni: { dates: string[], wishes?: string } → { days }. Nic nie zapisuje. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const auth = requireUser(req, true);
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;
  const body = await readJson(req);
  if ("error" in body) return body.error;
  const current = validId(id) ? getTrip(id, auth.user.id) : null;
  if (!current) return fail(404, "Nie ma takiej podróży");
  const o = (body.data ?? {}) as { dates?: unknown; wishes?: unknown };
  const tripDates = new Set(current.trip.days.map((d) => d.date));
  const dates = [...new Set(Array.isArray(o.dates) ? o.dates.filter((d): d is string => isDate(d) && tripDates.has(d)) : [])].sort();
  if (!dates.length || dates.length > MAX_DAYS_PER_CALL) return fail(400, `Podaj od 1 do ${MAX_DAYS_PER_CALL} dni wyjazdu`);
  if (!allowAttempt(`ai|${auth.user.id}`, 60, 60 * 60_000)) return fail(429, "Za dużo planów w ostatniej godzinie. Spróbuj później.");
  try {
    const days = await planDays(current.trip, dates, typeof o.wishes === "string" ? o.wishes : "");
    return ok({ days });
  } catch (e) {
    if (e instanceof AiError) return fail(e.status, e.message);
    console.error("plan", e);
    return fail(500, "Nie udało się ułożyć planu");
  }
}
