import type { NextRequest } from "next/server";
import { fail, ok, requireUser, validId } from "@/server/guard";
import { removeMember } from "@/server/trips";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Właściciel usuwa osobę z podróży. */
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string; userId: string }> }) {
  const auth = requireUser(req, true);
  if ("error" in auth) return auth.error;
  const { id, userId } = await ctx.params;
  if (!validId(id) || !validId(userId)) return fail(400, "Niepoprawne id");
  return removeMember(id, auth.user.id, userId) ? ok({ removed: true }) : fail(403, "Tylko właściciel może usuwać osoby z podróży");
}
