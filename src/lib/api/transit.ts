/**
 * Komunikacja miejska z OpenStreetMap: jakie są środki transportu (metro, tramwaje, autobusy…),
 * ile linii, kto je obsługuje, oraz stacje metra/kolei do pokazania na mapie.
 */
import { cachedCall, DAY } from "@/lib/api/cache";
import { coordsOf, overpass, tagsOf } from "@/lib/api/overpass";
import { text } from "@/lib/validate";

export type TransitMode = "subway" | "light_rail" | "tram" | "train" | "bus" | "trolleybus" | "ferry" | "funicular" | "monorail";

export const TRANSIT_MODES: Record<TransitMode, { label: string; emoji: string }> = {
  subway: { label: "Metro", emoji: "🚇" },
  light_rail: { label: "Kolej miejska / lekka", emoji: "🚈" },
  monorail: { label: "Kolejka jednoszynowa", emoji: "🚝" },
  tram: { label: "Tramwaje", emoji: "🚋" },
  train: { label: "Kolej podmiejska i regionalna", emoji: "🚆" },
  bus: { label: "Autobusy", emoji: "🚌" },
  trolleybus: { label: "Trolejbusy", emoji: "🚎" },
  ferry: { label: "Promy i tramwaje wodne", emoji: "⛴️" },
  funicular: { label: "Kolejki linowo-terenowe", emoji: "🚠" },
};

const ORDER: TransitMode[] = ["subway", "light_rail", "monorail", "tram", "train", "trolleybus", "bus", "ferry", "funicular"];

export interface TransitLine {
  ref: string;
  colour?: string;
  name?: string;
}

export interface TransitSummary {
  modes: { mode: TransitMode; lines: TransitLine[]; count: number }[];
  operators: string[];
}

export interface Station {
  id: string;
  name: string;
  lat: number;
  lng: number;
  kind: "subway" | "train" | "tram" | "ferry";
}

const COLOUR = /^#[0-9a-f]{3}([0-9a-f]{3})?$/i;

/** Podsumowanie sieci komunikacji w promieniu `radius` metrów od środka miasta. */
export async function transitSummary(lat: number, lng: number, radius = 4000): Promise<TransitSummary> {
  return cachedCall(
    `transit:${lat.toFixed(2)},${lng.toFixed(2)}`,
    14 * DAY,
    async () => {
      const els = await overpass(
        `[out:json][timeout:30];rel["type"="route"]["route"~"^(${ORDER.join("|")})$"](around:${radius},${lat.toFixed(5)},${lng.toFixed(5)});out tags 1500;`
      );
      const byMode = new Map<TransitMode, Map<string, TransitLine>>();
      const ops = new Map<string, number>();
      for (const e of els) {
        const t = tagsOf(e);
        const mode = t.route as TransitMode;
        if (!ORDER.includes(mode)) continue;
        // Pociągi dalekobieżne i autokary międzynarodowe nie są komunikacją miejską.
        if (mode === "train" && /^(long_distance|high_speed|international)$/.test(t.service ?? "")) continue;
        if (/flixbus|blablacar|regiojet|ouigo|eurostar|frecciarossa|italo|ntv|sncf voyageurs|ice\b/i.test(`${t.network ?? ""} ${t.operator ?? ""} ${t.brand ?? ""}`)) continue;
        // Linie planowane, w budowie lub zawieszone to nie jest coś, czym pojedziesz.
        if (t.state === "proposed" || t.state === "construction" || Object.keys(t).some((k) => /^(proposed|construction|disused|abandoned)(:|$)/.test(k)) || /construction|proposed|planned|w budowie|projekt/i.test(`${t.name ?? ""} ${t.ref ?? ""}`)) continue;
        const ref = text(t.ref || t.name, 40);
        if (!ref) continue;
        // Numery pojedynczych kursów pociągów (np. 21981) zamiast linii.
        if (mode === "train" && /^\d{4,}$/.test(ref)) continue;
        const lines = byMode.get(mode) ?? new Map<string, TransitLine>();
        if (!lines.has(ref)) lines.set(ref, { ref, ...(COLOUR.test(t.colour ?? "") ? { colour: t.colour } : {}), ...(t.name ? { name: text(t.name, 80) } : {}) });
        byMode.set(mode, lines);
        const op = text(t.network || t.operator, 80);
        if (op) op.split(";").forEach((o) => ops.set(o.trim(), (ops.get(o.trim()) ?? 0) + 1));
      }
      return {
        modes: ORDER.filter((m) => byMode.has(m)).map((mode) => {
          const lines = [...byMode.get(mode)!.values()].sort((a, b) => a.ref.localeCompare(b.ref, "pl", { numeric: true }));
          return { mode, count: lines.length, lines: lines.slice(0, 40) };
        }),
        operators: [...ops.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([o]) => o),
      };
    },
    (v) => !v.modes.length
  );
}

/** Stacje metra, kolei, przystanki tramwajowe i przystanie w prostokącie mapy. */
export async function findStations(bbox: [number, number, number, number]): Promise<Station[]> {
  const b = bbox.map((n) => n.toFixed(3)).join(",");
  return cachedCall(
    `stations:${b}`,
    14 * DAY,
    async () => {
      const els = await overpass(
        `[out:json][timeout:25];(
  node["railway"="station"](${b});
  node["station"="subway"](${b});
  node["railway"="tram_stop"]["name"](${b});
  node["amenity"="ferry_terminal"]["name"](${b});
);out tags 1200;`
      );
      const out: Station[] = [];
      const seen = new Set<string>();
      for (const e of els) {
        const t = tagsOf(e);
        const c = coordsOf(e);
        const name = text(t["name:pl"] || t.name, 100);
        if (!c || !name) continue;
        const kind: Station["kind"] =
          t.station === "subway" || t.subway === "yes" ? "subway" : t.railway === "tram_stop" ? "tram" : t.amenity === "ferry_terminal" ? "ferry" : "train";
        const key = `${kind}:${name.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ id: `${String(e.type)}/${String(e.id)}`, name, kind, ...c });
      }
      return out;
    },
    (v) => !v.length
  );
}
