/**
 * Konta i sesje.
 *  - hasła: scrypt z losową solą (node:crypto, bez dodatkowych bibliotek),
 *  - sesja: losowy token w ciasteczku HttpOnly + SameSite=Lax; w bazie tylko jego skrót SHA-256,
 *    więc wyciek pliku bazy nie pozwala nikogo zalogować,
 *  - limit prób logowania i rejestracji (ochrona przed zgadywaniem haseł).
 */
import "server-only";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { db } from "@/server/db";
import type { User } from "@/types/trip";

export const SESSION_COOKIE = "tp_session";
const SESSION_DAYS = 30;
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function scryptAsync(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => scrypt(password, salt, 64, SCRYPT, (err, key) => (err ? reject(err) : resolve(key))));
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

// Hasło porównywane z tym skrótem, gdy konta nie ma: odpowiedź trwa tyle samo, więc
// po czasie nie da się poznać, czy dany e-mail jest zarejestrowany.
const DUMMY_HASH = `scrypt$${Buffer.alloc(16).toString("base64")}$${Buffer.alloc(64).toString("base64")}`;

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [kind, salt, hash] = stored.split("$");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const key = await scryptAsync(password, Buffer.from(salt, "base64"));
  return key.length === expected.length && timingSafeEqual(key, expected);
}

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");
const newId = (prefix: string) => `${prefix}_${randomBytes(12).toString("hex")}`;

// ---------- Konta ----------

export function findUserByEmail(email: string): (User & { password: string }) | undefined {
  return db().prepare("SELECT id, name, email, password FROM users WHERE email = ?").get(email) as (User & { password: string }) | undefined;
}

/** Tworzy konto. */
export function createUser(name: string, email: string, passwordHash: string): User {
  const d = db();
  const id = newId("usr");
  d.prepare("INSERT INTO users (id, name, email, password, created_at) VALUES (?, ?, ?, ?, ?)").run(id, name, email, passwordHash, new Date().toISOString());
  return { id, name, email };
}

export { DUMMY_HASH };

export function passwordHashOf(userId: string): string | undefined {
  return (db().prepare("SELECT password FROM users WHERE id = ?").get(userId) as { password: string } | undefined)?.password;
}

export function setPassword(userId: string, hash: string): void {
  db().prepare("UPDATE users SET password = ? WHERE id = ?").run(hash, userId);
}

export function renameUser(userId: string, name: string): void {
  db().prepare("UPDATE users SET name = ? WHERE id = ?").run(name, userId);
}

/** Administrator serwera = pierwsze założone konto (ustawia m.in. klucz AI). */
export function isAdmin(userId: string): boolean {
  const first = db().prepare("SELECT id FROM users ORDER BY created_at, rowid LIMIT 1").get() as { id: string } | undefined;
  return first?.id === userId;
}

/**
 * Czy wolno założyć konto. Z TRIPPILOT_SIGNUP=invite tylko z ważnym zaproszeniem do podróży
 * (pierwsze konto zawsze można założyć). Ochrona publicznego serwera przed obcymi osobami.
 */
export function signupAllowed(invite: unknown): boolean {
  if (process.env.TRIPPILOT_SIGNUP !== "invite") return true;
  if (!db().prepare("SELECT 1 FROM users LIMIT 1").get()) return true;
  return typeof invite === "string" && !!db().prepare("SELECT 1 FROM trips WHERE invite_token = ?").get(invite);
}

// ---------- Sesje ----------

export function createSession(userId: string): { token: string; maxAge: number } {
  const token = randomBytes(32).toString("base64url");
  const maxAge = SESSION_DAYS * 24 * 3600;
  db().prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(sha256(token), userId, Date.now() + maxAge * 1000);
  return { token, maxAge };
}

/** Wylogowuje wszystkie urządzenia użytkownika poza sesją o podanym tokenie. */
export function destroyOtherSessions(userId: string, keepToken: string | undefined): void {
  db().prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?").run(userId, keepToken ? sha256(keepToken) : "");
}

export function destroySession(token: string | undefined): void {
  if (token) db().prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(token));
}

/** Zalogowany użytkownik z ciasteczka sesji albo null. */
export function currentUser(req: NextRequest): User | null {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const row = db()
    .prepare("SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?")
    .get(sha256(token), Date.now()) as User | undefined;
  return row ?? null;
}

const isHttps = (req: NextRequest) => req.nextUrl.protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";

export function setSessionCookie(res: NextResponse, req: NextRequest, token: string, maxAge: number): void {
  res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", path: "/", maxAge, secure: isHttps(req) });
}

export function clearSessionCookie(res: NextResponse, req: NextRequest): void {
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0, secure: isHttps(req) });
}

// ---------- Limit prób ----------

const attempts = new Map<string, { n: number; reset: number }>();

/** true = można próbować; false = za dużo prób w ostatnich 15 minutach. */
export function allowAttempt(key: string, max = 10, windowMs = 15 * 60_000): boolean {
  const now = Date.now();
  if (attempts.size > 10_000) for (const [k, v] of attempts) if (v.reset < now) attempts.delete(k);
  const a = attempts.get(key);
  if (!a || a.reset < now) {
    attempts.set(key, { n: 1, reset: now + windowMs });
    return true;
  }
  a.n++;
  return a.n <= max;
}

/** Po udanym logowaniu licznik prób dla tego klucza zaczyna się od nowa. */
export function resetAttempts(key: string): void {
  attempts.delete(key);
}

/**
 * Adres klienta do limitu prób. Nagłówek X-Forwarded-For może podać każdy, więc ufamy mu
 * tylko za własnym proxy (TRIPPILOT_TRUST_PROXY=1) i bierzemy ostatni wpis: ten dopisało proxy.
 * Bez proxy wszyscy dzielą klucz "direct" (limit na konto nadal działa).
 */
const TRUST_PROXY = process.env.TRIPPILOT_TRUST_PROXY === "1";
export function clientIp(req: NextRequest): string {
  if (!TRUST_PROXY) return "direct";
  return (req.headers.get("x-forwarded-for") ?? "").split(",").pop()?.trim() || "direct";
}
