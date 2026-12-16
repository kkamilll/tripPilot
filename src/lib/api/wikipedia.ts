/**
 * Prawdziwe atrakcje w okolicy dowolnego miejsca: geosearch Wikipedii (bez klucza).
 * Miejsce z artykułem jest zwykle warte zobaczenia, a liczba wyświetleń artykułu z ostatnich 30 dni
 * mówi, jak bardzo jest popularne teraz (wzrost w ostatnim tygodniu = miejsce „na fali”).
 * Filtrujemy typy miejsc do zwiedzania; najpierw polska Wikipedia, przy niedoborze angielska.
 */
import { cachedCall, DAY } from "@/lib/api/cache";
import { getJson, sleep } from "@/lib/api/http";
import { num, text } from "@/lib/validate";
import type { ActivityCategory } from "@/types/trip";

export interface Attraction {
  title: string;
  lat: number;
  lng: number;
  category: ActivityCategory;
  notes: string;
  /** Krótki opis z Wikipedii. */
  description?: string;
  link?: string;
  thumb?: string;
  /** Wyświetlenia artykułu w ostatnich 30 dniach (miara popularności). */
  views?: number;
  /** Stosunek średniej z ostatnich 7 dni do wcześniejszych (1 = bez zmian). */
  trend?: number;
}

type Lang = "pl" | "en";

const SIGHT: Record<Lang, RegExp> = {
  pl: /muze|museo|galeri|pinakotek|bazylik|katedr|kości[oó]ł|chiesa|duomo|świątyni|świątynia|meczet|synagog|cerkiew|santa |san |zamek|zamku|castel|pałac|palazzo|palác|pomnik|monument|park|ogr[oó]d|teatr|opera|wieża|wież[ay]|plac |piazza|rynek|most |fontann|opactw|klasztor|ruiny|amfiteatr|forum|łuk triumf|cmentarz|akwarium|zoo|wzgórze|punkt widokowy|latarni|twierdz|fort|bastion|ratusz|brama|akwedukt|term[ay]|bulwar|jaskini|wodospad|jezioro|zatoka|plaża|kaplic|sanktuarium|mauzoleum|obelisk/i,
  en: /museum|gallery|basilica|cathedral|church|chapel|abbey|monastery|temple|shrine|mosque|synagogue|castle|palace|fortress|fort\b|monument|memorial|statue|park|garden|theatre|theater|opera|tower|square|piazza|plaza|bridge|fountain|ruins|amphitheatre|forum|arch\b|cemetery|aquarium|zoo|viewpoint|lighthouse|city hall|town hall|gate|aqueduct|baths|promenade|waterfall|beach|lake|bay|cave|mausoleum|obelisk|market hall/i,
};
const SKIP = /stacj|dworzec|station|metro|linia |line\b|lotnisk|airport|uniwersytet|university|szkoła|school|szpital|hospital|konsulat|consulate|ambasad|embassy|diecezj|diocese|parafi|parish|gmina|dzielnic|district|osiedl|ulica|street|hotel|spółk|company|klub|club|stadion|stadium|księstwo|duchy|bitw|battle|związek|union|partia|party|cmentarzysk|przedlokacyjn|nieistniejąc|dawn[yaei] |rozebran|zburzon|former |demolished|archeolog/i;
const OUTDOOR = /park|ogr[oó]d|garden|zoo|akwarium|aquarium|plaża|beach|jezioro|lake|wzgórze|punkt widokowy|viewpoint|wodospad|waterfall|jaskini|cave|bulwar|promenade/i;

interface Page {
  title?: unknown;
  length?: unknown;
  description?: unknown;
  coordinates?: Array<{ lat?: unknown; lon?: unknown }>;
}

async function geosearch(lang: Lang, lat: number, lng: number, radius: number): Promise<Page[]> {
  const params = new URLSearchParams({
    action: "query",
    generator: "geosearch",
    ggscoord: `${lat.toFixed(5)}|${lng.toFixed(5)}`,
    ggsradius: String(Math.min(10_000, Math.round(radius))),
    ggslimit: "500",
    prop: "info|description|coordinates",
    colimit: "max", // inaczej współrzędne dostaje tylko 10 pierwszych stron
    format: "json",
    formatversion: "2",
    origin: "*",
  });
  const url = `https://${lang}.wikipedia.org/w/api.php?${params}`;
  // Wyszukiwarka Wikimedia bywa chwilowo przeciążona — ponawiamy z rosnącym odstępem.
  for (let attempt = 0; ; attempt++) {
    try {
      const json = await getJson<{ query?: { pages?: unknown }; error?: unknown }>(
        url,
        { headers: { "Api-User-Agent": "TripPilot/2.0 (trip planner)" } },
        12_000
      );
      if (json.error) throw new Error("busy");
      return Array.isArray(json.query?.pages) ? (json.query!.pages as Page[]) : [];
    } catch (e) {
      if (attempt >= 3) throw e;
      await sleep(800 * 2 ** attempt + Math.random() * 300);
    }
  }
}

function score(lang: Lang, pages: Page[]) {
  const out: { a: Attraction; score: number; lang: Lang }[] = [];
  for (const p of pages) {
    const title = text(p.title, 120);
    const desc = text(p.description, 200);
    const c = p.coordinates?.[0];
    const lat = num(c?.lat, -90, 90, NaN);
    const lng = num(c?.lon, -180, 180, NaN);
    if (!title || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const all = `${title} ${desc}`;
    if (SKIP.test(all) || !SIGHT[lang].test(all)) continue;
    const link = `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
    out.push({
      lang,
      score: num(p.length, 0, 1e7, 0),
      a: {
        title,
        lat: +lat.toFixed(6),
        lng: +lng.toFixed(6),
        category: OUTDOOR.test(all) ? "activity" : "sightseeing",
        notes: [desc ? `${desc[0].toUpperCase()}${desc.slice(1)}.` : "", `Więcej: ${link}`].filter(Boolean).join(" "),
        ...(desc ? { description: `${desc[0].toUpperCase()}${desc.slice(1)}` } : {}),
        link,
      },
    });
  }
  return out;
}

interface ViewsPage {
  title?: unknown;
  pageviews?: Record<string, unknown>;
  thumbnail?: { source?: unknown };
}

/** Wyświetlenia z 30 dni + miniatura dla listy artykułów (API oddaje je partiami). */
async function popularity(lang: Lang, titles: string[]): Promise<Map<string, { views: number; trend: number; thumb?: string }>> {
  const out = new Map<string, { views: number; trend: number; thumb?: string }>();
  const batches: string[][] = [];
  for (let i = 0; i < titles.length; i += 50) batches.push(titles.slice(i, i + 50));
  await Promise.all(batches.map((batch) => popularityBatch(lang, batch, out)));
  return out;
}

async function popularityBatch(lang: Lang, batch: string[], out: Map<string, { views: number; trend: number; thumb?: string }>): Promise<void> {
  let cont: Record<string, string> = {};
  for (let round = 0; round < 8; round++) {
    const params = new URLSearchParams({
      action: "query",
      titles: batch.join("|"),
      prop: "pageviews|pageimages",
      pvipdays: "30",
      piprop: "thumbnail",
      pithumbsize: "400",
      pilimit: "50",
      redirects: "1",
      format: "json",
      formatversion: "2",
      origin: "*",
      ...cont,
    });
    type Resp = { query?: { pages?: ViewsPage[] }; continue?: Record<string, unknown> };
    let json: Resp | null = null;
    // Przy chwilowym limicie zapytań (429) ponawiamy z odstępem, żeby nie zgubić popularnych miejsc.
    for (let attempt = 0; attempt < 3 && !json; attempt++) {
      if (attempt) await sleep(1000 * 2 ** attempt + Math.random() * 400);
      json = await getJson<Resp>(`https://${lang}.wikipedia.org/w/api.php?${params}`, { headers: { "Api-User-Agent": "TripPilot/2.0 (trip planner)" } }, 12_000).catch(() => null);
    }
    if (!json) break;
    for (const p of json.query?.pages ?? []) {
      const title = text(p.title, 120);
      if (!title) continue;
      const prev = out.get(title) ?? { views: 0, trend: 1 };
      const thumbRaw = text(p.thumbnail?.source, 500);
      const thumb = /^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(thumbRaw) ? thumbRaw : prev.thumb;
      if (p.pageviews && typeof p.pageviews === "object") {
        const daily = Object.entries(p.pageviews)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([, v]) => (typeof v === "number" ? v : null));
        const known = daily.filter((v): v is number => v !== null);
        const recent = daily.slice(-7).filter((v): v is number => v !== null);
        const older = daily.slice(0, -7).filter((v): v is number => v !== null);
        const avg = (l: number[]) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0);
        const views = known.reduce((a, b) => a + b, 0);
        // Trend liczymy tylko przy sensownej liczbie wyświetleń — inaczej to szum.
        const trend = avg(older) > 3 && recent.length >= 4 ? avg(recent) / avg(older) : 1;
        out.set(title, { views, trend: +trend.toFixed(2), thumb });
      } else if (thumb) out.set(title, { ...prev, thumb });
    }
    const next = json.continue;
    if (!next || typeof next.pvipcontinue !== "string") break;
    cont = Object.fromEntries(Object.entries(next).filter(([, v]) => typeof v === "string")) as Record<string, string>;
  }
}

/** Atrakcja jest „na fali”: wyraźny wzrost zainteresowania w ostatnim tygodniu. */
export const isTrending = (a: Pick<Attraction, "trend" | "views">) => (a.trend ?? 1) >= 1.5 && (a.views ?? 0) >= 150;

/** Do `limit` (max 60) atrakcji, od najpopularniejszych (wyświetlenia Wikipedii z ostatnich 30 dni). */
export async function findAttractions(lat: number, lng: number, radius = 6000, limit = 30): Promise<Attraction[]> {
  const all = await cachedCall(
    `attr3:${lat.toFixed(3)},${lng.toFixed(3)},${radius}`,
    3 * DAY,
    async () => {
      const found = score("pl", await geosearch("pl", lat, lng, radius).catch(() => []));
      if (found.length < 12) {
        const known = new Set(found.map((f) => `${f.a.lat.toFixed(3)},${f.a.lng.toFixed(3)}`));
        for (const e of score("en", await geosearch("en", lat, lng, radius).catch(() => []))) {
          // angielskie artykuły są dłuższe — skalujemy wynik
          if (!known.has(`${e.a.lat.toFixed(3)},${e.a.lng.toFixed(3)}`)) found.push({ ...e, score: e.score / 2 });
        }
      }
      const seen = new Set<string>();
      const top = found
        .sort((x, y) => y.score - x.score)
        .filter(({ a }) => !seen.has(a.title.toLowerCase()) && !!seen.add(a.title.toLowerCase()))
        .slice(0, 150);

      // Popularność: prawdziwe wyświetlenia artykułów. Bez nich zostaje kolejność wg długości.
      for (const lang of ["pl", "en"] as const) {
        const list = top.filter((x) => x.lang === lang);
        if (!list.length) continue;
        const pop = await popularity(lang, list.map((x) => x.a.title)).catch(() => new Map());
        for (const x of list) {
          const p = pop.get(x.a.title);
          if (!p) continue;
          x.a = { ...x.a, views: p.views, trend: p.trend, ...(p.thumb ? { thumb: p.thumb } : {}) };
          // en.wikipedia ma dużo więcej czytelników niż pl — porównujemy w podobnej skali.
          x.score = lang === "en" ? p.views / 8 : p.views;
        }
      }
      const withViews = top.some((x) => x.a.views !== undefined);
      return top
        .sort((x, y) => (withViews ? (y.a.views !== undefined ? y.score : -1) - (x.a.views !== undefined ? x.score : -1) : y.score - x.score))
        .slice(0, 60)
        .map((x) => x.a);
    },
    (v) => !v.length
  );
  return all.slice(0, limit);
}
