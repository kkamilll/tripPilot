import type { NextRequest } from "next/server";
import { destroyOtherSessions, SESSION_COOKIE } from "@/server/auth";
import { ok, requireUser } from "@/server/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Wylogowuje wszystkie inne urządzenia (to zostaje zalogowane). */
export async function POST(req: NextRequest) {
  const auth = requireUser(req, true);
  if ("error" in auth) return auth.error;
  destroyOtherSessions(auth.user.id, req.cookies.get(SESSION_COOKIE)?.value);
  return ok({ done: true });
}
