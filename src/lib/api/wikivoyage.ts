/**
 * Przewodnik z Wikivoyage (wolna, redagowana przez podróżników encyklopedia podróży, bez klucza):
 * jak się poruszać po mieście, dojazd z lotniska, bezpieczeństwo i oszustwa, lokalne zwyczaje.
 *
 * Artykuł dopasowujemy przez Wikidata (Nominatim → Q-id → linki do Wikivoyage), więc działa
 * niezależnie od tego, jak użytkownik nazwał cel. Najpierw polska wersja, a gdy brakuje w niej
 * danej sekcji — angielska.
 */
import { cachedCall, DAY } from "@/lib/api/cache";
import { placeInfo } from "@/lib/api/geocode";
import { getJson } from "@/lib/api/http";
import { distanceKm } from "@/lib/util";
import { num, text } from "@/lib/validate";

export type GuideSectionKey = "getAround" | "getIn" | "staySafe" | "respect" | "health" | "eat" | "drink" | "money" | "sleep";

export interface GuideSection {
  key: GuideSectionKey;
  title: string;
  text: string;
  lang: "pl" | "en";
  source: string;
}

export interface VoyageGuide {
  city?: { title: string; url: string; sections: GuideSection[] };
  country?: { title: string; url: string; sections: GuideSection[] };
  countryCode?: string;
}

const HEADINGS: Record<GuideSectionKey, { pl: RegExp; en: RegExp; title: string }> = {
  getAround: { pl: /^(komunikacja|transport|poruszanie si[eę])/i, en: /^get around/i, title: "Poruszanie się po mieście" },
  getIn: { pl: /^(dojazd|jak dojecha[cć])/i, en: /^get in/i, title: "Dojazd (lotnisko, dworce)" },
  staySafe: { pl: /^bezpiecze[nń]stwo/i, en: /^stay safe/i, title: "Bezpieczeństwo i oszustwa" },
  respect: { pl: /^(zwyczaje|savoir|szacunek|kultura)/i, en: /^respect/i, title: "Zwyczaje i zasady" },
  health: { pl: /^zdrowie/i, en: /^stay healthy/i, title: "Zdrowie" },
  eat: { pl: /^(gastronomia|jedzenie)/i, en: /^eat/i, title: "Jedzenie" },
  drink: { pl: /^(picie|napoje|imprezy|życie nocne)/i, en: /^drink/i, title: "Wyjście wieczorem" },
  money: { pl: /^(pieni[aą]dze|waluta)/i, en: /^(money|buy)/i, title: "Pieniądze i płatności" },
  sleep: { pl: /^(noclegi|nocleg|zakwaterowanie|spanie)/i, en: /^sleep/i, title: "Noclegi: gdzie spać" },
};

const CITY_KEYS: GuideSectionKey[] = ["getAround", "getIn", "staySafe", "respect", "eat", "drink", "sleep"];
const COUNTRY_KEYS: GuideSectionKey[] = ["staySafe", "respect", "health", "money", "getAround"];

/** Q-id → tytuły artykułów w pl/en Wikivoyage. */
async function sitelinks(qid: string): Promise<{ pl?: string; en?: string }> {
  const params = new URLSearchParams({
    action: "wbgetentities",
    ids: qid,
    props: "sitelinks",
    sitefilter: "plwikivoyage|enwikivoyage",
    format: "json",
    origin: "*",
  });
  const json = await getJson<{ entities?: Record<string, { sitelinks?: Record<string, { title?: unknown }> }> }>(
    `https://www.wikidata.org/w/api.php?${params}`,
    {},
    12_000
  );
  const links = json.entities?.[qid]?.sitelinks ?? {};
  const pl = text(links.plwikivoyage?.title, 200);
  const en = text(links.enwikivoyage?.title, 200);
  return { ...(pl ? { pl } : {}), ...(en ? { en } : {}) };
}

async function extract(lang: "pl" | "en", title: string): Promise<string> {
  const params = new URLSearchParams({
    action: "query",
    prop: "extracts",
    explaintext: "1",
    titles: title,
    redirects: "1",
    format: "json",
    formatversion: "2",
    origin: "*",
  });
  const json = await getJson<{ query?: { pages?: { extract?: unknown }[] } }>(
    `https://${lang}.wikivoyage.org/w/api.php?${params}`,
    { headers: { "Api-User-Agent": "TripPilot/2.0 (trip planner)" } },
    15_000
  );
  return typeof json.query?.pages?.[0]?.extract === "string" ? (json.query.pages[0].extract as string) : "";
}

/** Dzieli tekst artykułu na sekcje 2. poziomu; podsekcje zamienia na pogrubione nagłówki. */
function splitSections(raw: string): { heading: string; body: string }[] {
  const out: { heading: string; body: string }[] = [];
  let cur: { heading: string; lines: string[] } | null = null;
  for (const line of raw.split("\n")) {
    const h2 = line.match(/^==\s*([^=].*?)\s*==\s*$/);
    if (h2) {
      if (cur) out.push({ heading: cur.heading, body: cur.lines.join("\n") });
      cur = { heading: h2[1], lines: [] };
      continue;
    }
    if (!cur) continue;
    const sub = line.match(/^===+\s*(.*?)\s*===+\s*$/);
    if (sub) cur.lines.push("", `**${sub[1]}**`);
    else cur.lines.push(line);
  }
  if (cur) out.push({ heading: cur.heading, body: cur.lines.join("\n") });
  return out.map((s) => ({ heading: s.heading, body: s.body.replace(/\n{3,}/g, "\n\n").trim() }));
}

function clip(body: string, max: number): string {
  if (body.length <= max) return body;
  const cut = body.slice(0, max);
  const end = Math.max(cut.lastIndexOf("\n\n"), cut.lastIndexOf(". "));
  return `${cut.slice(0, end > max * 0.6 ? end + 1 : max).trim()} …`;
}

async function article(titles: { pl?: string; en?: string }, keys: GuideSectionKey[]): Promise<{ title: string; url: string; sections: GuideSection[] } | undefined> {
  const [plText, enText] = await Promise.all([
    titles.pl ? extract("pl", titles.pl).catch(() => "") : Promise.resolve(""),
    titles.en ? extract("en", titles.en).catch(() => "") : Promise.resolve(""),
  ]);
  const pl = splitSections(plText);
  const en = splitSections(enText);
  const sections: GuideSection[] = [];
  for (const key of keys) {
    const h = HEADINGS[key];
    const fromPl = pl.find((s) => h.pl.test(s.heading));
    // Polska sekcja bywa szczątkowa — bierzemy ją, jeśli ma treść.
    if (fromPl && fromPl.body.length >= 250) {
      sections.push({ key, title: h.title, text: clip(fromPl.body, 7000), lang: "pl", source: `https://pl.wikivoyage.org/wiki/${encodeURIComponent(titles.pl!.replace(/ /g, "_"))}` });
      continue;
    }
    const fromEn = en.find((s) => h.en.test(s.heading));
    if (fromEn && fromEn.body.length >= 120) {
      sections.push({ key, title: h.title, text: clip(fromEn.body, 7000), lang: "en", source: `https://en.wikivoyage.org/wiki/${encodeURIComponent(titles.en!.replace(/ /g, "_"))}` });
    }
  }
  if (!sections.length) return undefined;
  const main = titles.pl && plText ? { lang: "pl", t: titles.pl } : { lang: "en", t: titles.en ?? "" };
  return { title: main.t, url: `https://${main.lang}.wikivoyage.org/wiki/${encodeURIComponent(main.t.replace(/ /g, "_"))}`, sections };
}

/**
 * Q-id miasta po nazwie celu (polska Wikipedia), tylko gdy artykuł leży blisko punktu —
 * „Lizbona” → Q597, a nie dzielnica czy dystrykt, które zwraca geokoder.
 */
async function qidByName(name: string, at: { lat: number; lng: number }): Promise<string | undefined> {
  const title = name.split(",")[0].trim();
  if (title.length < 2) return undefined;
  const params = new URLSearchParams({
    action: "query",
    titles: title,
    redirects: "1",
    prop: "pageprops|coordinates",
    ppprop: "wikibase_item|disambiguation",
    format: "json",
    formatversion: "2",
    origin: "*",
  });
  const json = await getJson<{ query?: { pages?: { pageprops?: Record<string, unknown>; coordinates?: { lat?: unknown; lon?: unknown }[] }[] } }>(
    `https://pl.wikipedia.org/w/api.php?${params}`,
    { headers: { "Api-User-Agent": "TripPilot/2.0 (trip planner)" } },
    12_000
  );
  const page = json.query?.pages?.[0];
  if (!page?.pageprops || "disambiguation" in page.pageprops) return undefined;
  const c = page.coordinates?.[0];
  const lat = num(c?.lat, -90, 90, NaN);
  const lng = num(c?.lon, -180, 180, NaN);
  if (!Number.isFinite(lat) || distanceKm(at, { lat, lng }) > 40) return undefined;
  const qid = text(page.pageprops.wikibase_item, 20);
  return /^Q\d+$/.test(qid) ? qid : undefined;
}

/** Przewodnik dla miejsca: sekcje artykułu o mieście i o kraju. */
export async function voyageGuide(lat: number, lng: number, destination = ""): Promise<VoyageGuide> {
  return cachedCall(
    `voyage2:${destination.toLowerCase()}:${lat.toFixed(2)},${lng.toFixed(2)}`,
    14 * DAY,
    async () => {
      const guide: VoyageGuide = {};
      const byName = destination ? await qidByName(destination, { lat, lng }).catch(() => undefined) : undefined;
      if (byName) {
        const links = await sitelinks(byName).catch(() => ({}));
        if ("pl" in links || "en" in links) guide.city = await article(links, CITY_KEYS);
      }
      // Bez trafienia po nazwie: granica miasta, potem mniejsza/większa jednostka (dzielnica, powiat).
      for (const zoom of guide.city ? [] : [10, 12, 8]) {
        const info = await placeInfo(lat, lng, zoom).catch(() => null);
        if (info?.countryCode && !guide.countryCode) guide.countryCode = info.countryCode;
        if (!info?.wikidata) continue;
        const links = await sitelinks(info.wikidata).catch(() => ({}));
        if (!("pl" in links) && !("en" in links)) continue;
        guide.city = await article(links, CITY_KEYS);
        if (guide.city) break;
      }
      const country = await placeInfo(lat, lng, 3).catch(() => null);
      if (country?.countryCode) guide.countryCode = country.countryCode;
      if (country?.wikidata) {
        const links = await sitelinks(country.wikidata).catch(() => ({}));
        guide.country = await article(links, COUNTRY_KEYS);
      }
      return guide;
    },
    (v) => !v.city && !v.country
  );
}

/** Sam kod kraju dla punktu (szybko, z cache Nominatim). */
export async function countryCodeAt(lat: number, lng: number): Promise<string | undefined> {
  return cachedCall(`cc:${lat.toFixed(2)},${lng.toFixed(2)}`, 60 * DAY, async () => (await placeInfo(lat, lng, 3).catch(() => null))?.countryCode ?? "", (v) => !v).then((v) => v || undefined);
}
