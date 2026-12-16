/** Wspólny fetch do zewnętrznych API: limit czasu, bez ciasteczek i Referera. */
export async function request(url: string, init: RequestInit = {}, timeoutMs = 15_000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  // Zewnętrzny sygnał (np. anulowanie wyścigu serwerów) też przerywa zapytanie.
  const outer = init.signal;
  const onOuter = () => controller.abort();
  if (outer) {
    if (outer.aborted) controller.abort();
    else outer.addEventListener("abort", onOuter, { once: true });
  }
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      cache: "no-store",
    });
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener("abort", onOuter);
  }
}

export async function getJson<T = unknown>(url: string, init: RequestInit = {}, timeoutMs?: number): Promise<T> {
  const res = await request(url, { ...init, headers: { Accept: "application/json", ...init.headers } }, timeoutMs);
  if (!res.ok) throw new HttpError(res.status);
  return (await res.json()) as T;
}

export class HttpError extends Error {
  constructor(public status: number) {
    super(`HTTP ${status}`);
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
