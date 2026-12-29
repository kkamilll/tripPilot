"use client";

import { useEffect, useState } from "react";
import type { Rates } from "@/lib/money";

export class ApiError extends Error {
  constructor(message: string, public status: number, public data: Record<string, unknown> = {}) {
    super(message);
  }
}

/** Zapytanie JSON do własnego API. Błąd ma czytelny komunikat z serwera. */
export async function api<T = Record<string, unknown>>(url: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(url, {
      ...rest,
      cache: "no-store",
      headers: json !== undefined ? { "Content-Type": "application/json", ...rest.headers } : rest.headers,
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    throw new ApiError("Brak połączenia z serwerem", 0);
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    if (res.status === 401 && typeof window !== "undefined") window.dispatchEvent(new Event("tp:signed-out"));
    throw new ApiError(typeof data.error === "string" ? data.error : `Błąd serwera (${res.status})`, res.status, data);
  }
  return data as T;
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : "Coś poszło nie tak");

// ---------- Kursy walut (raz na sesję strony) ----------

let ratesPromise: Promise<{ rates: Rates; date: string | null; source: string }> | null = null;

export function useRates() {
  const [state, setState] = useState<{ rates: Rates; date: string | null; source: string } | null>(null);
  useEffect(() => {
    ratesPromise ??= api<{ rates: Rates; date: string | null; source: string }>("/api/rates").catch(() => {
      ratesPromise = null;
      return { rates: {}, date: null, source: "fallback" };
    });
    let alive = true;
    void ratesPromise.then((r) => alive && setState(r));
    return () => {
      alive = false;
    };
  }, []);
  return state ?? { rates: {} as Rates, date: null, source: "loading" };
}
