import type { NextRequest } from "next/server";
import { fail, ok, readJson, sameOrigin } from "@/server/guard";
import { deleteTrip, saveTrip } from "@/server/trips";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const validId = (id: string) => /^[\w-]{1,80}$/.test(id);

export async function PUT(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!validId(id)) return fail(400, "Niepoprawne id");
  const body = await readJson(req);
  if ("error" in body) return body.error;
  const saved = saveTrip(body.data, id);
  return saved ? ok({ trip: saved }) : fail(422, "Niepoprawne dane podróży");
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!validId(id)) return fail(400, "Niepoprawne id");
  if (!sameOrigin(req)) return fail(403, "Niedozwolone pochodzenie żądania");
  deleteTrip(id);
  return ok({ deleted: true });
}
