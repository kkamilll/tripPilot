/**
 * Google Gemini po stronie serwera. Klucz:
 *  - zmienna środowiskowa GEMINI_API_KEY (ma pierwszeństwo), albo
 *  - wklejony przez administratora w Ustawieniach (zapisany w bazie na tym komputerze).
 * Klucz nigdy nie trafia do przeglądarki; z AI korzystają wszyscy użytkownicy tego serwera.
 */
import "server-only";
import { db } from "@/server/db";
import { fetchJson, HttpError } from "@/server/external";

const BASE = process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com";
const DEFAULT_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

// ---------- Klucz ----------

export function geminiKey(): string | null {
  const env = process.env.GEMINI_API_KEY?.trim();
  if (env) return env;
  const row = db().prepare("SELECT value FROM settings WHERE key = 'gemini_key'").get() as { value: string } | undefined;
  return row?.value || null;
}

export function aiStatus(): { configured: boolean; source: "env" | "settings" | null; hint: string | null } {
  const env = !!process.env.GEMINI_API_KEY?.trim();
  const key = geminiKey();
  return { configured: !!key, source: env ? "env" : key ? "settings" : null, hint: key ? `…${key.slice(-4)}` : null };
}

export function setGeminiKey(key: string | null): void {
  if (key) db().prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('gemini_key', ?)").run(key);
  else db().prepare("DELETE FROM settings WHERE key = 'gemini_key'").run();
}

export const cleanKey = (v: unknown) => (typeof v === "string" ? v.replace(/[^\x21-\x7E]/g, "").slice(0, 200) : "");

// ---------- Model ----------

let resolvedModel: string | null = null;
const version = (name: string) => parseFloat(name.match(/(\d+(?:\.\d+)?)/)?.[1] ?? "0");

/** Modele są regularnie wycofywane: gdy domyślny zwraca 404, wybieramy najnowszy stabilny „flash”. */
async function discoverModel(key: string): Promise<string | null> {
  try {
    const data = await fetchJson<{ models?: { name?: string; supportedGenerationMethods?: string[] }[] }>(`${BASE}/v1beta/models?pageSize=1000`, { headers: { "x-goog-api-key": key } });
    const names = (data.models ?? [])
      .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
      .map((m) => String(m.name ?? "").replace(/^models\//, ""))
      .filter((n) => /^gemini-[\d.]+-flash/.test(n) && !/image|tts|audio|live|embed|thinking|computer|lite/.test(n));
    const stable = names.filter((n) => !/preview|exp/.test(n));
    return (stable.length ? stable : names).sort((a, b) => version(b) - version(a) || a.length - b.length)[0] ?? null;
  } catch {
    return null;
  }
}

export class AiError extends Error {
  constructor(message: string, public status = 502) {
    super(message);
  }
}

function explain(e: unknown): AiError {
  if (e instanceof AiError) return e;
  if (e instanceof HttpError) {
    if (e.status === 400 && /API_KEY_INVALID|API key not valid/i.test(e.body)) return new AiError("Klucz Gemini jest nieprawidłowy. Sprawdź go w Ustawieniach.", 400);
    if (e.status === 400 && /location is not supported/i.test(e.body)) return new AiError("Gemini nie działa w tym regionie.", 400);
    if (e.status === 401 || e.status === 403) return new AiError("Klucz Gemini nie ma dostępu. Sprawdź go w Ustawieniach.", 400);
    if (e.status === 429) return new AiError("Limit darmowych zapytań Gemini na teraz się wyczerpał. Spróbuj za minutę.", 429);
    if (e.status >= 500) return new AiError("Gemini jest chwilowo przeciążone. Spróbuj ponownie.", 503);
  }
  if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) return new AiError("Gemini nie odpowiedziało na czas. Spróbuj ponownie.", 504);
  return new AiError("Nie udało się połączyć z Gemini.", 502);
}

/**
 * Zapytanie o odpowiedź JSON w zadanym schemacie (structured output).
 * Zwraca sparsowany obiekt; walidację treści robi wywołujący.
 */
export async function generateJson(system: string, prompt: string, schema: object, timeoutMs = 150_000): Promise<unknown> {
  const key = geminiKey();
  if (!key) throw new AiError("AI nie jest skonfigurowane. Administrator musi wkleić klucz Gemini w Ustawieniach.", 400);
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: "application/json", responseSchema: schema, temperature: 0.6 },
  });
  const call = (model: string) =>
    fetchJson<{ candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[] }>(
      `${BASE}/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body },
      timeoutMs
    );
  let res;
  try {
    try {
      res = await call(resolvedModel ?? DEFAULT_MODEL);
    } catch (e) {
      if (!(e instanceof HttpError) || e.status !== 404) throw e;
      const next = await discoverModel(key);
      if (!next) throw e;
      resolvedModel = next;
      res = await call(next);
    }
  } catch (e) {
    throw explain(e);
  }
  const cand = res.candidates?.[0];
  const out = (cand?.content?.parts ?? []).map((p) => p.text ?? "").join("");
  if (!out) throw new AiError(cand?.finishReason === "SAFETY" ? "Gemini odmówiło odpowiedzi na to zapytanie." : "Gemini zwróciło pustą odpowiedź. Spróbuj ponownie.");
  try {
    return JSON.parse(out);
  } catch {
    throw new AiError("Gemini zwróciło niepoprawną odpowiedź. Spróbuj ponownie.");
  }
}

/** Szybki test klucza (lista modeli nic nie kosztuje). */
export async function testKey(key: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await fetchJson(`${BASE}/v1beta/models?pageSize=1`, { headers: { "x-goog-api-key": key } }, 10_000);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: explain(e).message };
  }
}
