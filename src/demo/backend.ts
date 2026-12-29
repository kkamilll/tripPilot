/**
 * Udawany serwer wersji demo: przechwytuje zapytania do /api/ i odpowiada w przeglądarce.
 * Zmiany są w sessionStorage, więc znikają po zamknięciu karty i nigdzie nie są wysyłane.
 */
import { FALLBACK_RATES } from "@/lib/catalog";
import { distanceKm, tripDates, uid } from "@/lib/util";
import { diaryInput, trip as normalizeTrip } from "@/lib/validate";
import { CITIES, DEMO_PHOTOS, planItems, seed, type DemoState } from "@/demo/data";
import type { Day, DayForecast, DiaryEntry } from "@/types/trip";

const KEY = "trippilot-demo";
const UNAVAILABLE = "Ta funkcja nie działa w wersji demo";

let state: DemoState | null = null;
/** Zdjęcia dodane w demo: tylko w pamięci karty. */
const uploads = new Map<string, string>();

function load(): DemoState {
  if (state) return state;
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as DemoState | null;
    if (saved) {
      // Po przeładowaniu strony dodane zdjęcia już nie istnieją.
      saved.entries = saved.entries.map((e) => ({ ...e, photos: e.photos.filter((p) => DEMO_PHOTOS.includes(p)) }));
      return (state = saved);
    }
  } catch {
    // brak dostępu do sessionStorage albo uszkodzony zapis: zaczynamy od nowa
  }
  return (state = seed());
}

function persist(): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // demo działa dalej, tylko nie przetrwa przeładowania
  }
}

export function resetDemo(): void {
  state = null;
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nic do usunięcia
  }
}

export const demoPhotoUrl = (name: string) => uploads.get(name) ?? `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/demo/${name}`;

type Result = { status?: number; data: unknown };
const ok = (data: unknown): Result => ({ data });
const fail = (status: number, error: string): Result => ({ status, data: { error } });

function places(q: string) {
  const s = q.trim().toLowerCase();
  const hits = CITIES.flatMap((c) => {
    const { name, country, countryCode, lat, lng } = c;
    return [
      { name, address: "", country, countryCode, lat, lng, kind: "city" },
      ...c.days.flatMap((d) => d.stops).map((p) => ({ name: p[4], address: p[5], country, countryCode, lat: p[6], lng: p[7], kind: "place" })),
    ];
  });
  return hits.filter((h) => h.name.toLowerCase().includes(s)).slice(0, 6);
}

const MONTH_MAX = [3, 5, 10, 15, 20, 24, 26, 25, 20, 14, 8, 4];

/** Zmyślona pogoda: pasuje do pory roku i jest zawsze taka sama dla danego dnia. */
const weather = (from: string, to: string): DayForecast[] =>
  tripDates(from, to).map((date, i) => {
    const tMax = MONTH_MAX[Number(date.slice(5, 7)) - 1] + ((i * 3) % 5) - 1;
    return { date, code: [1, 0, 3, 61, 2][i % 5], tMax, tMin: tMax - 7, rain: [10, 0, 25, 70, 15][i % 5] };
  });

function plan(id: string, dates: string[]): Result {
  const t = load().trips.find((x) => x.trip.id === id)?.trip;
  if (!t) return fail(404, "Nie ma takiej podróży");
  const city = CITIES.find((c) => t.lat !== null && t.lng !== null && distanceKm(c, { lat: t.lat, lng: t.lng }) < 30);
  if (!city) return fail(400, "Demo nie łączy się z AI. Przykładowy plan jest dla Krakowa i Lizbony.");
  const days: Day[] = dates.map((date) => {
    const d = city.days[Math.max(0, t.days.findIndex((x) => x.date === date)) % city.days.length];
    return { date, title: d.title, items: planItems(d.stops, uid("item")) };
  });
  return ok({ days });
}

function saveEntry(id: string | null, raw: unknown): Result {
  const s = load();
  const input = diaryInput(raw);
  if (!input) return fail(422, "Wpis potrzebuje tytułu, treści albo zdjęcia");
  const old = id ? s.entries.find((e) => e.id === id) : undefined;
  if (id && !old) return fail(404, "Nie ma takiego wpisu");
  const now = new Date().toISOString();
  const entry: DiaryEntry = { ...input, id: old?.id ?? uid("diary"), createdAt: old?.createdAt ?? now, updatedAt: now };
  s.entries = [entry, ...s.entries.filter((e) => e.id !== entry.id)];
  return ok({ entry });
}

export function handle(method: string, url: URL, body: unknown): Result {
  const s = load();
  const [, a, b, c] = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const json = (body ?? {}) as Record<string, unknown>;
  const q = url.searchParams;

  if (a === "auth") {
    if (b === "account") {
      if (method !== "PATCH" || typeof json.name !== "string") return fail(403, UNAVAILABLE);
      s.user = { ...s.user, name: json.name.trim().slice(0, 60) };
    }
    return ok({ user: s.user });
  }
  if (a === "settings") return ok({ configured: true, source: "settings", hint: "demo", canEdit: false });
  if (a === "rates") return ok({ rates: FALLBACK_RATES, date: null, source: "fallback" });
  if (a === "places") return ok({ results: places(q.get("q") ?? "") });
  if (a === "weather") return ok({ days: weather(q.get("from") ?? "", q.get("to") ?? "") });

  if (a === "trips") {
    if (!b) return ok({ trips: s.trips });
    const found = s.trips.find((x) => x.trip.id === b);
    if (c === "plan") return plan(b, (json.dates as string[]) ?? []);
    if (c) return fail(403, "Zaproszenia nie działają w wersji demo");
    if (method === "PUT") {
      const trip = normalizeTrip(json.trip);
      if (!trip || trip.id !== b) return fail(422, "Niepoprawne dane podróży");
      if (found) {
        found.trip = trip;
        found.meta = { ...found.meta, rev: found.meta.rev + 1 };
      } else s.trips.push({ trip, meta: { role: "owner", owner: { id: s.user.id, name: s.user.name }, members: [], invite: null, rev: 1 } });
      return ok({ trip, rev: found?.meta.rev ?? 1 });
    }
    if (method === "DELETE") {
      s.trips = s.trips.filter((x) => x !== found);
      s.entries = s.entries.map((e) => (e.tripId === b ? { ...e, tripId: null } : e));
      return ok({ result: "deleted" });
    }
    return found ? ok(found) : fail(404, "Nie ma takiej podróży");
  }

  if (a === "diary") {
    if (b === "photos" && body instanceof FormData) {
      const name = `${uid("").replace("_", "").padEnd(32, "0")}.jpg`;
      uploads.set(name, URL.createObjectURL(body.get("file") as File));
      const [lat, lng] = [body.get("lat"), body.get("lng")];
      s.photos[name] = { takenAt: (body.get("takenAt") as string | null) ?? null, lat: lat === null ? null : Number(lat), lng: lng === null ? null : Number(lng) };
      return ok({ name });
    }
    if (method === "GET") return ok({ entries: s.entries, photos: s.photos });
    if (method === "POST") return saveEntry(null, json);
    if (method === "PUT") return saveEntry(b, json);
    s.entries = s.entries.filter((e) => e.id !== b);
    return ok({ deleted: true });
  }
  return fail(404, UNAVAILABLE);
}

/** Podmienia fetch dla adresów /api/. Reszta (np. zdjęcia) idzie normalnie. */
export function installDemoBackend(): void {
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    if (typeof input !== "string" || !input.startsWith("/api/")) return real(input, init);
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : init?.body;
    const { status = 200, data } = handle(init?.method ?? "GET", new URL(input, window.location.origin), body);
    persist();
    return Response.json(data, { status });
  };
}
