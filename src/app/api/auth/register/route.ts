import { NextResponse, type NextRequest } from "next/server";
import { allowAttempt, clientIp, createSession, createUser, findUserByEmail, hashPassword, setSessionCookie, signupAllowed } from "@/server/auth";
import { fail, readJson } from "@/server/guard";
import { text } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: NextRequest) {
  const body = await readJson(req);
  if ("error" in body) return body.error;
  const o = (body.data ?? {}) as Record<string, unknown>;
  const name = text(o.name, 60);
  const email = text(o.email, 254).toLowerCase();
  const password = typeof o.password === "string" ? o.password : "";
  if (!name) return fail(400, "Podaj imię");
  if (!EMAIL.test(email)) return fail(400, "Podaj poprawny adres e-mail");
  if (password.length < 8) return fail(400, "Hasło musi mieć co najmniej 8 znaków");
  if (password.length > 200) return fail(400, "Hasło jest za długie");
  if (!allowAttempt(`register|${clientIp(req)}`, 20, 60 * 60_000)) return fail(429, "Za dużo prób. Spróbuj ponownie za jakiś czas.");
  if (!signupAllowed(o.invite)) return fail(403, "Na tym serwerze konto można założyć tylko z linku z zaproszeniem");
  if (findUserByEmail(email)) return fail(409, "Konto z tym adresem e-mail już istnieje");
  let user;
  try {
    user = createUser(name, email, await hashPassword(password));
  } catch {
    return fail(409, "Konto z tym adresem e-mail już istnieje");
  }
  const session = createSession(user.id);
  const res = NextResponse.json({ user }, { status: 201, headers: { "Cache-Control": "no-store" } });
  setSessionCookie(res, req, session.token, session.maxAge);
  return res;
}
