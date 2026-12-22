import type { NextRequest } from "next/server";
import { fail, ok, requireUser, validId } from "@/server/guard";
import { createInvite, revokeInvite } from "@/server/trips";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Nowy link z zaproszeniem (stary przestaje działać). */
export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = requireUser(req, true);
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;
  const token = validId(id) ? createInvite(id, auth.user.id) : null;
  return token ? ok({ invite: token }) : fail(403, "Tylko właściciel podróży może zapraszać");
}

/** Wyłącza link z zaproszeniem. */
export async function DELETE(req: NextRequest, ctx: Ctx) {
  const auth = requireUser(req, true);
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;
  return validId(id) && revokeInvite(id, auth.user.id) ? ok({ invite: null }) : fail(403, "Tylko właściciel podróży może zarządzać zaproszeniami");
}
