import type { NextRequest } from "next/server";
import { ok, requireUser } from "@/server/guard";
import { getRates } from "@/server/external";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Kursy walut NBP (PLN za 1 jednostkę). */
export async function GET(req: NextRequest) {
  const auth = requireUser(req);
  if ("error" in auth) return auth.error;
  const r = await getRates();
  return ok({ rates: r.rates, date: r.date, source: r.source });
}
