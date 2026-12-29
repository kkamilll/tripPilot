import type { NextRequest } from "next/server";
import { allowAttempt } from "@/server/auth";
import { fail, ok, requireUser } from "@/server/guard";
import { searchPlaces } from "@/server/external";
import { num } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Wyszukiwanie miejsc (OpenStreetMap): ?q=...&lat=&lng= (opcjonalnie okolica). */
export async function GET(req: NextRequest) {
  const auth = requireUser(req);
  if ("error" in auth) return auth.error;
  if (!allowAttempt(`places|${auth.user.id}`, 120, 60_000)) return fail(429, "Za dużo wyszukiwań. Odczekaj chwilę.");
  const p = req.nextUrl.searchParams;
  const lat = num(p.get("lat"), -90, 90, NaN);
  const lng = num(p.get("lng"), -180, 180, NaN);
  const near = Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : undefined;
  try {
    return ok({ results: await searchPlaces(p.get("q") ?? "", { near, span: 0.5, limit: 6 }) });
  } catch {
    return fail(503, "Wyszukiwarka miejsc jest chwilowo niedostępna");
  }
}
