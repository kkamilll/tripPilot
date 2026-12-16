/**
 * Najlepiej oceniane miejsca z Google Maps (Places API (New), Text Search) — opcjonalnie,
 * z własnym kluczem użytkownika. Daje to, czego nie ma OpenStreetMap: ocenę ★ i liczbę opinii.
 * Klucz idzie w nagłówku i wyłącznie do places.googleapis.com.
 */
import { cachedCall, DAY } from "@/lib/api/cache";
import { HttpError, request } from "@/lib/api/http";
import { num, safeUrl, text } from "@/lib/validate";

export interface RatedPlace {
  id: string;
  name: string;
  lat: number;
  lng: number;
  rating: number;
  reviews: number;
  /** 0–4 (od darmowego do bardzo drogiego). */
  price?: number;
  type?: string;
  address?: string;
  mapsUrl?: string;
  summary?: string;
  openNow?: boolean;
}

export type RatedCategory = "restaurants" | "cafes" | "bars" | "street" | "desserts" | "attractions" | "breakfast";

export const RATED_QUERIES: Record<RatedCategory, { label: string; emoji: string; query: string; type?: string }> = {
  restaurants: { label: "Restauracje", emoji: "🍽️", query: "best local restaurants", type: "restaurant" },
  street: { label: "Street food", emoji: "🌯", query: "best street food" },
  breakfast: { label: "Śniadania i brunch", emoji: "🥐", query: "best breakfast brunch" },
  cafes: { label: "Kawiarnie", emoji: "☕", query: "best specialty coffee cafe", type: "cafe" },
  desserts: { label: "Desery i lody", emoji: "🍨", query: "best gelato pastry dessert" },
  bars: { label: "Bary i rooftopy", emoji: "🍸", query: "best cocktail bars rooftop", type: "bar" },
  attractions: { label: "Atrakcje", emoji: "📸", query: "top tourist attractions", type: "tourist_attraction" },
};

const PRICE: Record<string, number> = {
  PRICE_LEVEL_FREE: 0,
  PRICE_LEVEL_INEXPENSIVE: 1,
  PRICE_LEVEL_MODERATE: 2,
  PRICE_LEVEL_EXPENSIVE: 3,
  PRICE_LEVEL_VERY_EXPENSIVE: 4,
};

const FIELDS = [
  "places.id",
  "places.displayName",
  "places.location",
  "places.rating",
  "places.userRatingCount",
  "places.priceLevel",
  "places.primaryTypeDisplayName",
  "places.shortFormattedAddress",
  "places.googleMapsUri",
  "places.editorialSummary",
  "places.currentOpeningHours.openNow",
  "places.businessStatus",
].join(",");

/**
 * Ranking jak w serwisach z ocenami: średnia ważona liczbą opinii (bayesowska), żeby 5,0 z 3 opinii
 * nie wygrywało z 4,7 z 12 000 opinii.
 */
export function ratedScore(p: Pick<RatedPlace, "rating" | "reviews">): number {
  const m = 250;
  const c = 4.2;
  return (p.rating * p.reviews + c * m) / (p.reviews + m);
}

/** Bardzo dużo opinii = miejsce masowo odwiedzane (często viralowe). */
export const isCrowdFavourite = (p: Pick<RatedPlace, "rating" | "reviews">) => p.reviews >= 3000 && p.rating >= 4.4;

export async function searchRated(key: string, category: RatedCategory, near: { lat: number; lng: number }, city: string): Promise<RatedPlace[]> {
  return searchPlaces(key, category, RATED_QUERIES[category], near, city);
}

export type StayCategory = "hotels" | "boutique" | "budget" | "hostels" | "apartments";

export const STAY_QUERIES: Record<StayCategory, { label: string; emoji: string; query: string; type?: string }> = {
  hotels: { label: "Najlepsze hotele", emoji: "🏨", query: "best rated hotels", type: "lodging" },
  boutique: { label: "Butikowe", emoji: "✨", query: "best boutique hotels", type: "lodging" },
  budget: { label: "Tanie i dobre", emoji: "💸", query: "best cheap budget hotels", type: "lodging" },
  hostels: { label: "Hostele", emoji: "🛏️", query: "best hostels", type: "hostel" },
  apartments: { label: "Apartamenty", emoji: "🏠", query: "best serviced apartments aparthotel", type: "lodging" },
};

/** Noclegi z ocenami Google (★ i liczba opinii). */
export async function searchStays(key: string, category: StayCategory, near: { lat: number; lng: number }, city: string): Promise<RatedPlace[]> {
  return searchPlaces(key, `stay-${category}`, STAY_QUERIES[category], near, city);
}

async function searchPlaces(key: string, id: string, q: { query: string; type?: string }, near: { lat: number; lng: number }, city: string): Promise<RatedPlace[]> {
  return cachedCall(
    `gp:${id}:${near.lat.toFixed(3)},${near.lng.toFixed(3)}`,
    2 * DAY,
    async () => {
      const res = await request(
        "https://places.googleapis.com/v1/places:searchText",
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key.trim(), "X-Goog-FieldMask": FIELDS },
          body: JSON.stringify({
            textQuery: `${q.query} in ${city}`.slice(0, 200),
            languageCode: "pl",
            locationBias: { circle: { center: { latitude: near.lat, longitude: near.lng }, radius: 6000 } },
            ...(q.type ? { includedType: q.type } : {}),
            minRating: 4,
          }),
        },
        15_000
      );
      if (!res.ok) throw new HttpError(res.status);
      const json = (await res.json()) as { places?: Record<string, unknown>[] };
      const out: RatedPlace[] = [];
      for (const p of json.places ?? []) {
        if (p.businessStatus && p.businessStatus !== "OPERATIONAL") continue;
        const loc = (p.location ?? {}) as Record<string, unknown>;
        const lat = num(loc.latitude, -90, 90, NaN);
        const lng = num(loc.longitude, -180, 180, NaN);
        const name = text((p.displayName as Record<string, unknown> | undefined)?.text, 120);
        if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        const summary = text((p.editorialSummary as Record<string, unknown> | undefined)?.text, 300);
        const type = text((p.primaryTypeDisplayName as Record<string, unknown> | undefined)?.text, 60);
        const hours = p.currentOpeningHours as Record<string, unknown> | undefined;
        out.push({
          id: text(p.id, 120) || name,
          name,
          lat: +lat.toFixed(6),
          lng: +lng.toFixed(6),
          rating: num(p.rating, 0, 5, 0),
          reviews: Math.round(num(p.userRatingCount, 0, 1e8, 0)),
          ...(typeof p.priceLevel === "string" && p.priceLevel in PRICE ? { price: PRICE[p.priceLevel] } : {}),
          ...(type ? { type } : {}),
          ...(text(p.shortFormattedAddress, 160) ? { address: text(p.shortFormattedAddress, 160) } : {}),
          ...(safeUrl(p.googleMapsUri) ? { mapsUrl: safeUrl(p.googleMapsUri) } : {}),
          ...(summary ? { summary } : {}),
          ...(typeof hours?.openNow === "boolean" ? { openNow: hours.openNow } : {}),
        });
      }
      return out.sort((a, b) => ratedScore(b) - ratedScore(a));
    },
    (v) => !v.length
  );
}

export function describeRated(p: RatedPlace): string {
  return [
    `★ ${p.rating.toFixed(1)} (${p.reviews.toLocaleString("pl-PL")} opinii w Google).`,
    p.summary ? `${p.summary}.` : "",
    p.address ? `Adres: ${p.address}.` : "",
    p.mapsUrl ? `Mapy Google: ${p.mapsUrl}` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export const priceLabel = (n?: number) => (n === undefined ? "" : n === 0 ? "za darmo" : "$".repeat(n));
