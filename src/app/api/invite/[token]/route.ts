import type { NextRequest } from "next/server";
import { allowAttempt, clientIp } from "@/server/auth";
import { fail, ok, requireUser } from "@/server/guard";
import { acceptInvite, invitePreview } from "@/server/trips";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ token: string }> };

/** Podgląd zaproszenia (bez logowania). */
export async function GET(req: NextRequest, ctx: Ctx) {
  if (!allowAttempt(`invite|${clientIp(req)}`, 60)) return fail(429, "Za dużo prób");
  const { token } = await ctx.params;
  const p = invitePreview(token);
  return p ? ok({ trip: p }) : fail(404, "Zaproszenie jest nieważne albo wygasło");
}

/** Dołączenie do podróży z zaproszenia. */
export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = requireUser(req, true);
  if ("error" in auth) return auth.error;
  const { token } = await ctx.params;
  const r = acceptInvite(token, auth.user.id);
  return r ? ok(r) : fail(404, "Zaproszenie jest nieważne albo wygasło");
}
