import { NextResponse, type NextRequest } from "next/server";
import { allowAttempt, clientIp, createSession, DUMMY_HASH, findUserByEmail, resetAttempts, setSessionCookie, verifyPassword } from "@/server/auth";
import { fail, readJson } from "@/server/guard";
import { text } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const body = await readJson(req);
  if ("error" in body) return body.error;
  const o = (body.data ?? {}) as Record<string, unknown>;
  const email = text(o.email, 254).toLowerCase();
  const password = typeof o.password === "string" ? o.password.slice(0, 200) : "";
  if (!email || !password) return fail(400, "Podaj e-mail i hasło");
  const ip = clientIp(req);
  const accountKey = `login|${email}`;
  if (!allowAttempt(accountKey) || (ip !== "direct" && !allowAttempt(`login|${ip}`, 50)))
    return fail(429, "Za dużo nieudanych prób. Odczekaj 15 minut.");
  const user = findUserByEmail(email);
  const valid = await verifyPassword(password, user?.password ?? DUMMY_HASH);
  if (!user || !valid) return fail(401, "Nieprawidłowy e-mail lub hasło");
  resetAttempts(accountKey);
  const session = createSession(user.id);
  const res = NextResponse.json({ user: { id: user.id, name: user.name, email: user.email } }, { headers: { "Cache-Control": "no-store" } });
  setSessionCookie(res, req, session.token, session.maxAge);
  return res;
}
