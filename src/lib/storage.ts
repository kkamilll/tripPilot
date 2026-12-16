/**
 * Zapis w przeglądarce + kopia zapasowa JSON.
 * Klucze localStorage są takie same jak w poprzednich wersjach (dane się nie gubią).
 */
import { uid } from "@/lib/util";
import { LIMITS, modelName, trips as normalizeTrips } from "@/lib/validate";
import type { AIProvider, AISettings, Trip } from "@/types/trip";

export const TRIPS_KEY = "trippilot_trips_v1";
/** Kopia podróży z przeglądarki po przeniesieniu do bazy (nieużywana, na wszelki wypadek). */
export const TRIPS_BACKUP_KEY = "trippilot_trips_backup_v1";
const SETTINGS_KEY = "trippilot_ai_settings_v1";
// Klucz API: domyślnie w sessionStorage, w localStorage tylko po zaznaczeniu „Zapamiętaj”.
const API_KEY_KEY = "trippilot_ai_key_v1";
const PLACES_KEY_KEY = "trippilot_places_key_v1";
const DEMO_IDS = new Set(["trip_rome_demo", "trip_zakopane_demo"]);

export const DEFAULT_MODELS: Record<AIProvider, string> = {
  offline: "",
  gemini: "gemini-2.5-flash",
  openai: "gpt-4o-mini",
};

export const DEFAULT_SETTINGS: AISettings = {
  provider: "offline",
  apiKey: "",
  model: DEFAULT_MODELS.gemini,
  rememberKey: false,
  placesKey: "",
};

const browser = () => typeof window !== "undefined";

export function parseTrips(raw: string | null): Trip[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    return Array.isArray(data) ? normalizeTrips(data).filter((t) => !DEMO_IDS.has(t.id)) : [];
  } catch {
    return [];
  }
}

export function loadTrips(): Trip[] {
  if (!browser()) return [];
  try {
    return parseTrips(localStorage.getItem(TRIPS_KEY));
  } catch {
    return [];
  }
}

/** false = zapis się nie udał (np. brak miejsca). */
export function saveTrips(list: Trip[]): boolean {
  if (!browser()) return true;
  try {
    localStorage.setItem(TRIPS_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

// ---------- Ustawienia asystenta ----------

const cleanKey = (v: unknown) => (typeof v === "string" ? v.replace(/[^\x21-\x7E]/g, "").slice(0, 256) : "");

function baseSettings(raw: unknown): Omit<AISettings, "apiKey" | "placesKey"> {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const provider: AIProvider = o.provider === "gemini" || o.provider === "openai" ? o.provider : "offline";
  return {
    provider,
    model: modelName(o.model, DEFAULT_MODELS[provider] || DEFAULT_MODELS.gemini),
    rememberKey: o.rememberKey === true,
  };
}

export function loadSettings(): AISettings {
  if (!browser()) return DEFAULT_SETTINGS;
  try {
    const parsed = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
    const base = baseSettings(parsed);
    // Bardzo stare wersje trzymały klucz w ustawieniach — przenosimy go.
    const legacy = cleanKey(parsed?.apiKey);
    if (legacy) {
      base.rememberKey = true;
      localStorage.setItem(API_KEY_KEY, legacy);
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(base));
    }
    const store = base.rememberKey ? localStorage : sessionStorage;
    return { ...base, apiKey: cleanKey(store.getItem(API_KEY_KEY) || ""), placesKey: cleanKey(store.getItem(PLACES_KEY_KEY) || "") };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(s: AISettings): void {
  if (!browser()) return;
  try {
    const base = baseSettings(s);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(base));
    localStorage.removeItem(API_KEY_KEY);
    sessionStorage.removeItem(API_KEY_KEY);
    const key = cleanKey(s.apiKey);
    if (key && base.provider !== "offline") (base.rememberKey ? localStorage : sessionStorage).setItem(API_KEY_KEY, key);
    localStorage.removeItem(PLACES_KEY_KEY);
    sessionStorage.removeItem(PLACES_KEY_KEY);
    const places = cleanKey(s.placesKey);
    if (places) (base.rememberKey ? localStorage : sessionStorage).setItem(PLACES_KEY_KEY, places);
  } catch {
    // ignore
  }
}

// ---------- Kopia zapasowa ----------

export function downloadBackup(list: Trip[]): void {
  const json = JSON.stringify({ app: "TripPilot", version: 1, exportedAt: new Date().toISOString(), trips: list }, null, 2);
  const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `trippilot-kopia-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type ImportResult = { ok: true; trips: Trip[]; skipped: number } | { ok: false; error: string };

export function parseBackup(json: string): ImportResult {
  if (json.length > LIMITS.importBytes) return { ok: false, error: "Plik jest za duży (maks. 5 MB)" };
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return { ok: false, error: "To nie jest poprawny plik JSON" };
  }
  const raw = Array.isArray(data) ? data : (data as { trips?: unknown } | null)?.trips;
  if (!Array.isArray(raw)) return { ok: false, error: "W pliku nie ma listy podróży" };
  const list = normalizeTrips(raw);
  if (list.length === 0) return { ok: false, error: "Plik nie zawiera żadnej poprawnej podróży" };
  return { ok: true, trips: list, skipped: Math.max(0, raw.length - list.length) };
}

/** Import dokłada podróże, nigdy nie nadpisuje. Kolidujące ID dostają nowe. */
export function mergeTrips(existing: Trip[], incoming: Trip[]): Trip[] {
  const ids = new Set(existing.map((t) => t.id));
  const added = incoming.map((t) => {
    const next = ids.has(t.id) ? { ...t, id: uid("trip") } : t;
    ids.add(next.id);
    return next;
  });
  return [...added, ...existing];
}

/** Usuwa wszystkie dane TripPilot: podróże z bazy oraz ustawienia, klucze i pamięć podręczną z przeglądarki. */
export async function wipeAllData(): Promise<void> {
  const res = await fetch("/api/trips", { method: "DELETE", cache: "no-store" }).catch(() => null);
  if (res && !res.ok && res.status !== 404) throw new Error(`Nie udało się wyczyścić bazy (HTTP ${res.status})`);
  for (const store of [localStorage, sessionStorage]) {
    const keys: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k?.startsWith("trippilot_")) keys.push(k);
    }
    keys.forEach((k) => store.removeItem(k));
  }
}
