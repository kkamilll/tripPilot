import type { NextRequest } from "next/server";
import { fail, ok, readJson, requireUser, validId } from "@/server/guard";
import { deleteEntry, saveEntry } from "@/server/diary";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(req: NextRequest, ctx: Ctx) {
  const auth = requireUser(req, true);
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;
  if (!validId(id)) return fail(400, "Niepoprawne id");
  const body = await readJson(req);
  if ("error" in body) return body.error;
  const r = saveEntry(auth.user.id, id, body.data);
  return r.ok ? ok({ entry: r.entry }) : fail(r.status, r.error);
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const auth = requireUser(req, true);
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;
  return validId(id) && deleteEntry(auth.user.id, id) ? ok({ deleted: true }) : fail(404, "Nie ma takiego wpisu");
}
