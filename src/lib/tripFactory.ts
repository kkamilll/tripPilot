/** Tworzenie nowej podróży z formularza, opcjonalnie od razu z planem i listą pakowania. */
import { COVER_IDS, TRIP_TYPES } from "@/lib/catalog";
import { formatMoney } from "@/lib/money";
import { estimateBudget } from "@/lib/planner/budget";
import { packingList } from "@/lib/planner/packing";
import { suggestItinerary } from "@/lib/planner/suggestions";
import { findPreset } from "@/lib/presets";
import { points, tripDays, tripStatus, uid } from "@/lib/util";
import type { CurrencyCode, Trip, TripType, WeatherType } from "@/types/trip";

export interface TripDraft {
  title: string;
  destination: string;
  country: string;
  emoji: string;
  coverGradient: string;
  startDate: string;
  endDate: string;
  travelers: number;
  tripType: TripType;
  weather: WeatherType;
  currency: CurrencyCode;
  budgetLimit: number;
  location?: { lat: number; lng: number };
}

export function draftFromTrip(t: Trip): TripDraft {
  return {
    title: t.title,
    destination: t.destination,
    country: t.country,
    emoji: t.emoji,
    coverGradient: t.coverGradient,
    startDate: t.startDate,
    endDate: t.endDate,
    travelers: t.travelers,
    tripType: t.tripType,
    weather: t.weather,
    currency: t.currency,
    budgetLimit: t.budgetLimit,
    location: t.locationVerified ? { lat: t.centerLat, lng: t.centerLng } : undefined,
  };
}

/** Nakłada poprawki z formularza edycji na istniejącą podróż. */
export function applyDraft(t: Trip, d: TripDraft): Trip {
  const next: Trip = {
    ...t,
    ...d,
    title: d.title.trim() || t.title,
    destination: d.destination.trim() || t.destination,
    country: d.country.trim() || t.country,
    centerLat: d.location?.lat ?? t.centerLat,
    centerLng: d.location?.lng ?? t.centerLng,
    locationVerified: d.location ? true : t.locationVerified,
  };
  delete (next as Partial<TripDraft>).location;
  // Punkty z dni, których już nie ma, przenosimy na ostatni dzień zamiast je gubić.
  const days = tripDays(next);
  next.itinerary = next.itinerary.map((i) => (i.day > days ? { ...i, day: days } : i));
  next.status = tripStatus(next);
  return next;
}

export async function createTrip(d: TripDraft, autofill: boolean): Promise<Trip> {
  const preset = findPreset(d.destination);
  const loc = d.location ?? (preset ? { lat: preset.lat, lng: preset.lng } : undefined);
  const base: Trip = {
    id: uid("trip"),
    title: d.title.trim() || `${d.destination.trim()}: ${TRIP_TYPES[d.tripType].label}`,
    destination: d.destination.trim(),
    country: d.country.trim() || preset?.country || "Świat",
    coverGradient: d.coverGradient || COVER_IDS[Math.floor(Math.random() * COVER_IDS.length)],
    emoji: d.emoji || preset?.emoji || TRIP_TYPES[d.tripType].emoji,
    startDate: d.startDate,
    endDate: d.endDate < d.startDate ? d.startDate : d.endDate,
    travelers: Math.max(1, Math.round(d.travelers)),
    tripType: d.tripType,
    weather: d.weather,
    status: "planning",
    currency: d.currency,
    budgetLimit: Math.max(0, d.budgetLimit),
    centerLat: loc?.lat ?? 52.2297,
    centerLng: loc?.lng ?? 21.0122,
    locationVerified: !!loc,
    itinerary: [],
    expenses: [],
    packing: [],
    notes: [],
    chatHistory: [],
    diary: [],
    createdAt: new Date().toISOString(),
  };
  base.status = tripStatus(base);
  if (!autofill) return base;

  const trip = { ...base, packing: packingList(base) };
  if (trip.budgetLimit <= 0) trip.budgetLimit = estimateBudget(trip).total;
  const plan = await suggestItinerary(trip).catch(() => null);
  if (plan && plan.source !== "template") trip.itinerary = plan.items;

  trip.chatHistory = [
    {
      id: uid("msg"),
      role: "assistant",
      timestamp: new Date().toISOString(),
      content: `Podróż **${trip.title}** gotowa.\n\n• Plan: ${trip.itinerary.length ? points(trip.itinerary.length) : "pusty, napisz „Wygeneruj plan dnia”"}\n• Pakowanie: ${trip.packing.length} rzeczy\n• Budżet: ${formatMoney(trip.budgetLimit, trip.currency)}\n\nO co jeszcze zadbać?`,
    },
  ];
  return trip;
}
