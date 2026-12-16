/**
 * Klient modeli językowych z kluczem użytkownika (Gemini lub OpenAI), wołany prosto z przeglądarki.
 * Klucz idzie w nagłówku (nigdy w URL) i wyłącznie do API wybranego dostawcy.
 */
import { HttpError, request } from "@/lib/api/http";
import { DEFAULT_MODELS } from "@/lib/storage";
import { LIMITS, modelName } from "@/lib/validate";
import type { AISettings } from "@/types/trip";

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

const GEMINI = (model: string) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
const OPENAI = "https://api.openai.com/v1/chat/completions";

export const aiEnabled = (s: AISettings) => s.provider !== "offline" && !!s.apiKey.trim();
export const providerName = (s: AISettings) => (s.provider === "openai" ? "OpenAI" : "Gemini");

async function post(url: string, headers: Record<string, string>, body: unknown, timeoutMs: number) {
  const res = await request(
    url,
    { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) },
    timeoutMs
  );
  if (!res.ok) throw new HttpError(res.status);
  return res.json();
}

function auth(s: AISettings): Record<string, string> {
  const key = s.apiKey.trim();
  return s.provider === "gemini" ? { "x-goog-api-key": key } : { Authorization: `Bearer ${key}` };
}

const configured = (s: AISettings) => modelName(s.model, DEFAULT_MODELS[s.provider] || DEFAULT_MODELS.gemini);

/**
 * Modele są regularnie wycofywane. Gdy ustawiony model zwraca 404, pytamy dostawcę o listę
 * dostępnych i wybieramy najnowszy szybki model (na czas sesji).
 */
const resolved = new Map<string, string>();
const model = (s: AISettings) => resolved.get(`${s.provider}:${configured(s)}`) ?? configured(s);

const version = (name: string) => {
  const m = name.match(/(\d+(?:\.\d+)?)/);
  return m ? parseFloat(m[1]) : 0;
};

async function discoverModel(s: AISettings): Promise<string | null> {
  try {
    if (s.provider === "gemini") {
      const res = await request("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000", { headers: auth(s) }, 15_000);
      if (!res.ok) return null;
      const data = (await res.json()) as { models?: { name?: unknown; supportedGenerationMethods?: unknown }[] };
      const names = (data.models ?? [])
        .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes("generateContent"))
        .map((m) => String(m.name ?? "").replace(/^models\//, ""))
        .filter((n) => /^gemini-[\d.]+-flash/.test(n) && !/image|tts|audio|live|embed|thinking|computer/.test(n));
      const stable = names.filter((n) => !/preview|exp|lite/.test(n));
      const pool = stable.length ? stable : names.filter((n) => !/exp/.test(n));
      return pool.sort((a, b) => version(b) - version(a) || a.length - b.length)[0] ?? null;
    }
    const res = await request("https://api.openai.com/v1/models", { headers: auth(s) }, 15_000);
    if (!res.ok) return null;
    const data = (await res.json()) as { data?: { id?: unknown }[] };
    const ids = (data.data ?? []).map((m) => String(m.id ?? ""));
    for (const re of [/^gpt-5(\.\d+)?-mini$/, /^gpt-4\.1-mini$/, /^gpt-4o-mini$/, /^gpt-5(\.\d+)?$/]) {
      const hit = ids.filter((id) => re.test(id)).sort((a, b) => version(b) - version(a))[0];
      if (hit) return hit;
    }
    return null;
  } catch {
    return null;
  }
}

/** Wykonuje zapytanie; przy 404 (model wycofany) raz ponawia z automatycznie wybranym modelem. */
async function withModel<T>(s: AISettings, run: (model: string) => Promise<T>): Promise<T> {
  try {
    return await run(model(s));
  } catch (e) {
    if (!(e instanceof HttpError) || e.status !== 404) throw e;
    const next = await discoverModel(s);
    if (!next || next === model(s)) throw e;
    resolved.set(`${s.provider}:${configured(s)}`, next);
    return run(next);
  }
}

/** Nazwa modelu faktycznie używanego (po ewentualnej podmianie). */
export const activeModel = (s: AISettings) => model(s);

/** Zwykła odpowiedź tekstowa (rozmowa). */
export async function chat(s: AISettings, system: string, turns: ChatTurn[]): Promise<string> {
  return withModel(s, (m) => chatWith(s, m, system, turns));
}

async function chatWith(s: AISettings, m: string, system: string, turns: ChatTurn[]): Promise<string> {
  let out: unknown;
  if (s.provider === "gemini") {
    const data = await post(
      GEMINI(m),
      auth(s),
      {
        systemInstruction: { parts: [{ text: system }] },
        contents: turns.map((t) => ({ role: t.role === "assistant" ? "model" : "user", parts: [{ text: t.content }] })),
      },
      30_000
    );
    out = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  } else {
    const data = await post(
      OPENAI,
      auth(s),
      { model: m, messages: [{ role: "system", content: system }, ...turns] },
      30_000
    );
    out = data?.choices?.[0]?.message?.content;
  }
  if (typeof out !== "string" || !out.trim()) throw new Error("AI: pusta odpowiedź");
  return out.slice(0, LIMITS.chat).trim();
}

/** Prosty opis schematu JSON → zamieniany na format każdego z dostawców. */
export type Schema =
  | { type: "string"; enum?: readonly string[] }
  | { type: "number" | "integer" }
  | { type: "array"; items: Schema }
  | { type: "object"; properties: Record<string, Schema> };

function toOpenAI(s: Schema): unknown {
  if (s.type === "array") return { type: "array", items: toOpenAI(s.items) };
  if (s.type === "object") {
    return {
      type: "object",
      additionalProperties: false,
      required: Object.keys(s.properties),
      properties: Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, toOpenAI(v)])),
    };
  }
  return s.type === "string" && s.enum ? { type: "string", enum: s.enum } : { type: s.type };
}

function toGemini(s: Schema): unknown {
  if (s.type === "array") return { type: "ARRAY", items: toGemini(s.items) };
  if (s.type === "object") {
    return {
      type: "OBJECT",
      required: Object.keys(s.properties),
      properties: Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, toGemini(v)])),
    };
  }
  return s.type === "string" && s.enum ? { type: "STRING", enum: s.enum } : { type: s.type.toUpperCase() };
}

/** Odpowiedź w ustrukturyzowanym JSON zgodnym ze schematem. */
export async function structured<T>(s: AISettings, prompt: string, schema: Schema, timeoutMs = 90_000): Promise<T> {
  return withModel(s, (m) => structuredWith<T>(s, m, prompt, schema, timeoutMs));
}

async function structuredWith<T>(s: AISettings, m: string, prompt: string, schema: Schema, timeoutMs: number): Promise<T> {
  let out: unknown;
  if (s.provider === "gemini") {
    const data = await post(
      GEMINI(m),
      auth(s),
      {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", responseSchema: toGemini(schema), temperature: 0.6 },
      },
      timeoutMs
    );
    out = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  } else {
    const data = await post(
      OPENAI,
      auth(s),
      {
        model: m,
        messages: [{ role: "user", content: prompt }],
        response_format: { type: "json_schema", json_schema: { name: "result", strict: true, schema: toOpenAI(schema) } },
      },
      timeoutMs
    );
    out = data?.choices?.[0]?.message?.content;
  }
  if (typeof out !== "string") throw new Error("AI: pusta odpowiedź");
  try {
    return JSON.parse(out) as T;
  } catch {
    throw new Error("AI: niepoprawny JSON");
  }
}

// ---------- Wyszukiwanie w sieci ----------

export interface WebSource {
  title: string;
  url: string;
}

export interface WebAnswer {
  text: string;
  sources: WebSource[];
}

function addSource(list: WebSource[], url: unknown, title: unknown) {
  const href = typeof url === "string" && /^https:\/\//.test(url) ? url.slice(0, 2048) : "";
  if (!href || list.some((x) => x.url === href)) return;
  list.push({ url: href, title: typeof title === "string" && title.trim() ? title.trim().slice(0, 120) : new URL(href).hostname });
}

/**
 * Odpowiedź modelu z aktualnym wyszukiwaniem w internecie:
 * Gemini — Grounding with Google Search, OpenAI — narzędzie web_search (Responses API).
 * Zwraca tekst i listę źródeł.
 */
export async function webSearch(s: AISettings, prompt: string, timeoutMs = 120_000): Promise<WebAnswer> {
  return withModel(s, async (m) => {
    const sources: WebSource[] = [];
    let out = "";
    if (s.provider === "gemini") {
      const data = await post(GEMINI(m), auth(s), { contents: [{ role: "user", parts: [{ text: prompt }] }], tools: [{ google_search: {} }], generationConfig: { temperature: 0.4 } }, timeoutMs);
      const cand = data?.candidates?.[0];
      out = (Array.isArray(cand?.content?.parts) ? cand.content.parts : []).map((p: { text?: unknown }) => (typeof p.text === "string" ? p.text : "")).join("");
      for (const c of cand?.groundingMetadata?.groundingChunks ?? []) addSource(sources, c?.web?.uri, c?.web?.title);
    } else {
      const call = (tool: string) => post("https://api.openai.com/v1/responses", auth(s), { model: m, tools: [{ type: tool }], input: prompt }, timeoutMs);
      let data;
      try {
        data = await call("web_search");
      } catch (e) {
        // Starsze konta/modele znają tylko wersję „preview” narzędzia.
        if (!(e instanceof HttpError) || e.status !== 400) throw e;
        data = await call("web_search_preview");
      }
      for (const item of Array.isArray(data?.output) ? data.output : []) {
        if (item?.type !== "message") continue;
        for (const c of Array.isArray(item.content) ? item.content : []) {
          if (c?.type !== "output_text" || typeof c.text !== "string") continue;
          out += c.text;
          for (const a of Array.isArray(c.annotations) ? c.annotations : []) if (a?.type === "url_citation") addSource(sources, a.url, a.title);
        }
      }
    }
    if (!out.trim()) throw new Error("AI: pusta odpowiedź");
    return { text: out.slice(0, LIMITS.chat).trim(), sources: sources.slice(0, 12) };
  });
}

/** Wyciąga JSON z odpowiedzi tekstowej (np. w bloku ```json). */
export function parseJsonLoose<T>(raw: string): T | null {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : raw;
  const start = body.search(/[[{]/);
  if (start < 0) return null;
  const open = body[start];
  const end = body.lastIndexOf(open === "[" ? "]" : "}");
  if (end <= start) return null;
  try {
    return JSON.parse(body.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}

/** Czytelny opis błędu dla użytkownika. */
export function describeError(err: unknown): string {
  if (err instanceof DOMException && err.name === "AbortError") return "przekroczono czas odpowiedzi";
  if (err instanceof HttpError) {
    if (err.status === 401 || err.status === 403) return "klucz API został odrzucony, sprawdź go w ustawieniach";
    if (err.status === 429) return "przekroczono limit zapytań u dostawcy";
    if (err.status === 404) return "model niedostępny, wpisz aktualną nazwę modelu w ustawieniach";
    return `błąd serwera (${err.status})`;
  }
  if (err instanceof Error && err.message.startsWith("AI:")) return "AI zwróciło nieczytelną odpowiedź";
  return "brak połączenia z API";
}
