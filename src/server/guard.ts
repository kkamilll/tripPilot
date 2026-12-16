/**
 * Ochrona API: zapis tylko z tej samej strony (Origin = Host), tylko JSON, limit rozmiaru.
 * Blokuje sytuację, w której obca strona otwarta w przeglądarce próbuje zmienić dane w lokalnej bazie.
 */
import "server-only";
import { NextResponse, type NextRequest } from "next/server";

const MAX_BODY = 5 * 1024 * 1024;

export const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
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

/** Odczyt treści żądania z kontrolą pochodzenia, typu i rozmiaru. */
export async function readJson(req: NextRequest): Promise<{ data: unknown } | { error: NextResponse }> {
  if (!sameOrigin(req)) return { error: fail(403, "Niedozwolone pochodzenie żądania") };
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) return { error: fail(415, "Wymagany JSON") };
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_BODY) return { error: fail(413, "Za duże dane") };
  const text = await req.text();
  if (text.length > MAX_BODY) return { error: fail(413, "Za duże dane") };
  try {
    return { data: JSON.parse(text) };
  } catch {
    return { error: fail(400, "Niepoprawny JSON") };
  }
}
