import type { NextRequest } from "next/server";
import { fail, ok, readJson, requireUser } from "@/server/guard";
import { listEntries, photoMeta, saveEntry } from "@/server/diary";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Wpisy pamiętnika zalogowanego użytkownika (tylko jego) i data/GPS ich zdjęć. */
export async function GET(req: NextRequest) {
  const auth = requireUser(req);
  if ("error" in auth) return auth.error;
  return ok({ entries: listEntries(auth.user.id), photos: photoMeta(auth.user.id) });
}

export async function POST(req: NextRequest) {
  const auth = requireUser(req, true);
  if ("error" in auth) return auth.error;
  const body = await readJson(req);
  if ("error" in body) return body.error;
  const r = saveEntry(auth.user.id, null, body.data);
  return r.ok ? ok({ entry: r.entry }) : fail(r.status, r.error);
}
