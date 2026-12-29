import type { NextRequest } from "next/server";
import { ok, requireUser } from "@/server/guard";
import { listTrips } from "@/server/trips";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Podróże zalogowanego użytkownika (własne i udostępnione) + informacje o dostępie. */
export async function GET(req: NextRequest) {
  const auth = requireUser(req);
  if ("error" in auth) return auth.error;
  return ok({ trips: listTrips(auth.user.id) });
}
