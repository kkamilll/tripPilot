import { NextResponse, type NextRequest } from "next/server";
import { allowAttempt, clearSessionCookie, destroyOtherSessions, hashPassword, passwordHashOf, renameUser, SESSION_COOKIE, setPassword, verifyPassword } from "@/server/auth";
import { db, tx } from "@/server/db";
import { deleteAllPhotos } from "@/server/diary";
import { fail, ok, readJson, requireUser } from "@/server/guard";
import { deleteAllForUser } from "@/server/trips";
import { text } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function checkPassword(userId: string, password: unknown): Promise<boolean> {
  if (!allowAttempt(`pass|${userId}`, 10)) return false;
  const hash = passwordHashOf(userId);
  return !!hash && typeof password === "string" && (await verifyPassword(password.slice(0, 200), hash));
}

/** Zmiana imienia ({ name }) albo hasła ({ currentPassword, newPassword }). */
export async function PATCH(req: NextRequest) {
  const auth = requireUser(req, true);
  if ("error" in auth) return auth.error;
  const body = await readJson(req);
  if ("error" in body) return body.error;
  const o = (body.data ?? {}) as Record<string, unknown>;
  if ("name" in o) {
    const name = text(o.name, 60);
    if (!name) return fail(400, "Podaj imię");
    renameUser(auth.user.id, name);
    return ok({ user: { ...auth.user, name } });
  }
  const next = typeof o.newPassword === "string" ? o.newPassword : "";
  if (next.length < 8) return fail(400, "Nowe hasło musi mieć co najmniej 8 znaków");
  if (next.length > 200) return fail(400, "Hasło jest za długie");
  if (!(await checkPassword(auth.user.id, o.currentPassword))) return fail(403, "Obecne hasło jest nieprawidłowe");
  setPassword(auth.user.id, await hashPassword(next));
  // Po zmianie hasła wylogowujemy wszystkie inne urządzenia.
  destroyOtherSessions(auth.user.id, req.cookies.get(SESSION_COOKIE)?.value);
  return ok({ changed: true });
}

/** Usunięcie konta ({ password }): własne podróże, pamiętnik i zdjęcia znikają. */
export async function DELETE(req: NextRequest) {
  const auth = requireUser(req, true);
  if ("error" in auth) return auth.error;
  const body = await readJson(req);
  if ("error" in body) return body.error;
  if (!(await checkPassword(auth.user.id, (body.data as { password?: unknown })?.password))) return fail(403, "Hasło jest nieprawidłowe");
  deleteAllPhotos(auth.user.id);
  tx(() => {
    deleteAllForUser(auth.user.id);
    db().prepare("DELETE FROM users WHERE id = ?").run(auth.user.id);
  });
  const res = NextResponse.json({ deleted: true }, { headers: { "Cache-Control": "no-store" } });
  clearSessionCookie(res, req);
  return res;
}
