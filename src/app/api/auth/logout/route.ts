import { NextResponse, type NextRequest } from "next/server";
import { clearSessionCookie, destroySession, SESSION_COOKIE } from "@/server/auth";
import { fail, sameOrigin } from "@/server/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail(403, "Niedozwolone pochodzenie żądania");
  destroySession(req.cookies.get(SESSION_COOKIE)?.value);
  const res = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  clearSessionCookie(res, req);
  return res;
}
