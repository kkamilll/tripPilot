/**
 * Ochrona API: zapis tylko z tej samej strony (Origin = Host), tylko JSON, limit rozmiaru,
 * a dane podróży tylko dla zalogowanego użytkownika.
 * Blokuje sytuację, w której obca strona otwarta w przeglądarce próbuje zmienić dane w bazie.
 */
import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/server/auth";
import type { User } from "@/types/trip";

const MAX_BODY = 5 * 1024 * 1024;

export const fail = (status: number, error: string, extra?: Record<string, unknown>) =>
  NextResponse.json({ error, ...extra }, { status, headers: { "Cache-Control": "no-store" } });
export const ok = (data: unknown) => NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });

export function sameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/**
 * Treść żądania, ale najwyżej `max` bajtów: czytamy strumień i przerywamy po przekroczeniu,
 * więc wysyłanie bez Content-Length (chunked) nie zapcha pamięci serwera. null = za duże.
 */
export async function readBody(req: NextRequest, max: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (Number(req.headers.get("content-length") ?? 0) > max) return null;
  if (!req.body) return new Uint8Array();
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** Odczyt treści żądania z kontrolą pochodzenia, typu i rozmiaru. */
export async function readJson(req: NextRequest): Promise<{ data: unknown } | { error: NextResponse }> {
  if (!sameOrigin(req)) return { error: fail(403, "Niedozwolone pochodzenie żądania") };
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) return { error: fail(415, "Wymagany JSON") };
  const bytes = await readBody(req, MAX_BODY);
  if (!bytes) return { error: fail(413, "Za duże dane") };
  try {
    return { data: JSON.parse(new TextDecoder().decode(bytes)) };
  } catch {
    return { error: fail(400, "Niepoprawny JSON") };
  }
}

/** Zalogowany użytkownik albo gotowa odpowiedź 401. Dla zapisów sprawdza też pochodzenie. */
export function requireUser(req: NextRequest, write = false): { user: User } | { error: NextResponse } {
  if (write && !sameOrigin(req)) return { error: fail(403, "Niedozwolone pochodzenie żądania") };
  const user = currentUser(req);
  return user ? { user } : { error: fail(401, "Zaloguj się") };
}

export const validId = (id: string) => /^[\w-]{1,80}$/.test(id);
