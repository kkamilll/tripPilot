import type { NextRequest } from "next/server";
import { ok, requireUser } from "@/server/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = requireUser(req);
  if ("error" in auth) return auth.error;
  return ok({ user: auth.user });
}
