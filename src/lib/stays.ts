/**
 * Noclegi: hotele, hostele i apartamenty z OpenStreetMap (bez klucza), szacunek ceny za noc,
 * ocena położenia względem planu oraz linki do wyszukiwarek z datami i liczbą osób.
 */
import { cachedCall, DAY } from "@/lib/api/cache";
import { coordsOf, overpass, tagsOf } from "@/lib/api/overpass";
import { convert } from "@/lib/money";
import { arrangeDays } from "@/lib/planner/smartDay";
import { ccOf, countryFactor } from "@/lib/pricing";
import { distanceKm, tripDays, uid } from "@/lib/util";
import { safeUrl, text } from "@/lib/validate";
import type { NoteItem, Trip } from "@/types/trip";

export type StayKind = "hotel" | "hostel" | "guest_house" | "apartment" | "motel";

export const STAY_KINDS: Record<StayKind, { label: string; emoji: string }> = {
  hotel: { label: "Hotel", emoji: "🏨" },
  hostel: { label: "Hostel", emoji: "🛏️" },
  guest_house: { label: "Pensjonat / B&B", emoji: "🏡" },
  apartment: { label: "Apartament", emoji: "🏠" },
  motel: { label: "Motel", emoji: "🚗" },
};

export interface Stay {
  id: string;
  name: string;
  kind: StayKind;
  lat: number;
  lng: number;
  stars?: number;
  website?: string;
  address?: string;
  /** Ma wpis w Wikipedii — zwykle znany, historyczny hotel. */
  famous?: boolean;
}

/** Noclegi w promieniu `radius` m od środka miasta. */
export async function findStays(lat: number, lng: number, radius = 3000): Promise<Stay[]> {
  return cachedCall(
    `stays:${lat.toFixed(3)},${lng.toFixed(3)},${radius}`,
    7 * DAY,
    async () => {
      const els = await overpass(
        `[out:json][timeout:25];nwr["tourism"~"^(hotel|hostel|guest_house|apartment|motel)$"]["name"](around:${radius},${lat},${lng});out center tags 500;`
      );
      const out: Stay[] = [];
      for (const e of els) {
        const t = tagsOf(e);
        const c = coordsOf(e);
        const kind = t.tourism as StayKind;
        if (!c || !(kind in STAY_KINDS)) continue;
        const stars = parseFloat(t.stars ?? "");
        const street = text(t["addr:street"], 80);
        out.push({
          id: `${String(e.type)}/${String(e.id)}`,
          name: text(t["name:pl"] || t.name, 120),
          kind,
          ...c,
          ...(stars >= 1 && stars <= 5 ? { stars: Math.round(stars) } : {}),
          ...(safeUrl(t.website || t["contact:website"]) ? { website: safeUrl(t.website || t["contact:website"]) } : {}),
          ...(street ? { address: `${street}${t["addr:housenumber"] ? ` ${text(t["addr:housenumber"], 12)}` : ""}` } : {}),
          ...(t.wikidata || t.wikipedia ? { famous: true } : {}),
        });
      }
      return out.filter((s) => s.name);
    },
    (v) => !v.length
  );
}

/** Cena za noc (EUR, poziom strefy euro) za pokój 2-os. albo, w hostelu, za łóżko. */
const NIGHT_EUR = { hostel: 35, guest_house: 80, apartment: 110, motel: 75, hotel: [110, 60, 75, 110, 160, 320] } as const;

/** Szacunek za noc dla całej grupy w walucie podróży. */
export function nightCost(trip: Trip, s: { kind: StayKind; stars?: number } | { priceLevel?: number }, cc?: string): number {
  let eur: number;
  let perBed = false;
  if ("kind" in s) {
    perBed = s.kind === "hostel";
    eur = s.kind === "hotel" ? NIGHT_EUR.hotel[s.stars ?? 0] : NIGHT_EUR[s.kind];
  } else {
    eur = [70, 70, 110, 180, 320][s.priceLevel ?? 2] ?? 110;
  }
  const units = perBed ? trip.travelers : Math.ceil(trip.travelers / 2);
  return Math.round(convert(eur * units * countryFactor(ccOf(trip, cc)), "EUR", trip.currency));
}

export function nights(trip: Trip): number {
  return Math.max(1, tripDays(trip) - 1);
}

/** Środek ciężkości miejsc z planu (gdzie warto spać) albo środek miasta. */
export function planCenter(trip: Trip): { lat: number; lng: number; fromPlan: boolean } {
  const pts = trip.itinerary.filter((i) => i.lat !== undefined && i.lng !== undefined && i.category !== "hotel" && i.category !== "transport");
  if (pts.length < 2) return { lat: trip.centerLat, lng: trip.centerLng, fromPlan: false };
  return { lat: pts.reduce((a, p) => a + p.lat!, 0) / pts.length, lng: pts.reduce((a, p) => a + p.lng!, 0) / pts.length, fromPlan: true };
}

/** Średnia odległość (km) od noclegu do miejsc z planu — im mniej, tym mniej dojazdów. */
export function avgDistanceToPlan(trip: Trip, at: { lat: number; lng: number }): number | undefined {
  const pts = trip.itinerary.filter((i) => i.lat !== undefined && i.lng !== undefined && i.category !== "hotel");
  if (!pts.length) return undefined;
  return pts.reduce((a, p) => a + distanceKm(at, { lat: p.lat!, lng: p.lng! }), 0) / pts.length;
}

/** Ranking: położenie (blisko planu / centrum) + standard + znane miejsce. */
export function rankStays(trip: Trip, list: Stay[]): Stay[] {
  const c = planCenter(trip);
  const score = (s: Stay) => -distanceKm(c, s) * 1.2 + (s.stars ?? (s.kind === "hotel" ? 3 : 2.5)) * 0.25 + (s.famous ? 0.6 : 0) + (s.website ? 0.15 : 0);
  return [...list].sort((a, b) => score(b) - score(a));
}

const ymd = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? d : "");

/** Linki do wyszukiwarek noclegów z datami i liczbą osób (bez klucza, nic nie wysyłamy sami). */
export function stayLinks(trip: Trip, place?: string): { label: string; url: string }[] {
  const city = trip.destination;
  const q = place ? `${place}, ${city}` : city;
  const inD = ymd(trip.startDate);
  const outD = ymd(trip.endDate) && trip.endDate !== trip.startDate ? trip.endDate : "";
  const n = Math.max(1, trip.travelers);
  const enc = encodeURIComponent;
  const booking = `https://www.booking.com/searchresults.html?ss=${enc(q)}${inD ? `&checkin=${inD}` : ""}${outD ? `&checkout=${outD}` : ""}&group_adults=${n}&no_rooms=${Math.ceil(n / 2)}&group_children=0`;
  const links = [
    { label: "Booking", url: booking },
    { label: "Google Hotels", url: `https://www.google.com/travel/hotels?q=${enc(place ? q : `hotele ${city}`)}` },
  ];
  if (!place) {
    links.push({ label: "Airbnb", url: `https://www.airbnb.com/s/${enc(city)}/homes?adults=${n}${inD ? `&checkin=${inD}` : ""}${outD ? `&checkout=${outD}` : ""}` });
    links.push({ label: "Hostelworld", url: `https://www.google.com/search?q=${enc(`hostelworld hostels ${city}`)}` });
  } else {
    links.push({ label: "Opinie", url: `https://www.google.com/maps/search/?api=1&query=${enc(q)}` });
  }
  return links;
}

/**
 * Ustawia nocleg podróży: od niego zaczyna się trasa każdego dnia, dodaje notatkę z linkami
 * i, jeśli trzeba, przelicza godziny w dniach.
 */
export function setBase(trip: Trip, base: { name: string; lat: number; lng: number }, note?: string): Trip {
  const notes: NoteItem[] = trip.notes.some((x) => x.title === `Nocleg: ${base.name}`)
    ? trip.notes
    : [
        ...trip.notes,
        {
          id: uid("note"),
          title: `Nocleg: ${base.name}`,
          type: "note",
          content: [note, `Mapa: https://www.google.com/maps/search/?api=1&query=${base.lat},${base.lng}`, ...stayLinks(trip, base.name).map((l) => `${l.label}: ${l.url}`)].filter(Boolean).join("\n"),
        } as NoteItem,
      ];
  const next = { ...trip, base: { name: base.name.slice(0, 120), lat: +base.lat.toFixed(6), lng: +base.lng.toFixed(6) }, notes };
  return arrangeDays(next, Array.from({ length: tripDays(trip) }, (_, i) => i + 1));
}

export function clearBase(trip: Trip): Trip {
  const { base: _drop, ...rest } = trip;
  void _drop;
  return arrangeDays(rest as Trip, Array.from({ length: tripDays(trip) }, (_, i) => i + 1));
}
