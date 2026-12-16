/**
 * Trwały cache odpowiedzi zewnętrznych API (localStorage z terminem ważności).
 * Darmowe serwery (Overpass, Wikipedia, Nominatim) bywają przeciążone — dane o mieście
 * zmieniają się rzadko, więc nie pytamy o nie przy każdym otwarciu zakładki.
 */
const PREFIX = "trippilot_cache_v1:";
const MAX_BYTES = 400_000; // pojedynczy wpis: nie zapychamy miejsca na podróże

interface Entry<T> {
  at: number;
  data: T;
}

const mem = new Map<string, Entry<unknown>>();

export function readCache<T>(key: string, ttlMs: number): T | undefined {
  const hit = mem.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.data as T;
  if (typeof window === "undefined") return undefined;
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return undefined;
    const entry = JSON.parse(raw) as Entry<T>;
    if (typeof entry?.at !== "number" || Date.now() - entry.at > ttlMs) {
      localStorage.removeItem(PREFIX + key);
      return undefined;
    }
    mem.set(key, entry);
    return entry.data;
  } catch {
    return undefined;
  }
}

export function writeCache<T>(key: string, data: T): void {
  const entry: Entry<T> = { at: Date.now(), data };
  mem.set(key, entry);
  if (typeof window === "undefined") return;
  try {
    const raw = JSON.stringify(entry);
    if (raw.length > MAX_BYTES) return;
    localStorage.setItem(PREFIX + key, raw);
  } catch {
    pruneCache();
  }
}

/** Usuwa najstarsze wpisy cache (np. gdy brakuje miejsca). */
export function pruneCache(keep = 20): void {
  if (typeof window === "undefined") return;
  try {
    const entries: { k: string; at: number }[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith(PREFIX)) continue;
      try {
        entries.push({ k, at: (JSON.parse(localStorage.getItem(k) || "{}") as Entry<unknown>).at ?? 0 });
      } catch {
        entries.push({ k, at: 0 });
      }
    }
    entries.sort((a, b) => b.at - a.at).slice(keep).forEach((e) => localStorage.removeItem(e.k));
  } catch {
    // ignore
  }
}

export const DAY = 86_400_000;

/** Wywołanie z cache: najpierw pamięć/localStorage, potem `load`. Wyniki puste nie są zapisywane. */
/** Trwające pobrania — drugie wywołanie z tym samym kluczem czeka na pierwsze zamiast pobierać od nowa. */
const inflight = new Map<string, Promise<unknown>>();

export async function cachedCall<T>(key: string, ttlMs: number, load: () => Promise<T>, isEmpty?: (v: T) => boolean): Promise<T> {
  const hit = readCache<T>(key, ttlMs);
  if (hit !== undefined) return hit;
  const running = inflight.get(key) as Promise<T> | undefined;
  if (running) return running;
  const p = load().then((data) => {
    if (!isEmpty?.(data)) writeCache(key, data);
    return data;
  });
  inflight.set(key, p);
  try {
    return await p;
  } finally {
    inflight.delete(key);
  }
}
