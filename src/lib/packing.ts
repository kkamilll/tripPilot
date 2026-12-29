/** Lista pakowania dopasowana do długości wyjazdu, pogody i zainteresowań. */
import { tripDates, uid } from "@/lib/util";
import type { DayForecast, PackingCategory, PackingItem, Trip } from "@/types/trip";

export type Climate = "warm" | "mild" | "cold" | "rainy";

export const CLIMATES: Record<Climate, string> = {
  warm: "Ciepło (powyżej 22°)",
  mild: "Umiarkowanie (10-22°)",
  cold: "Zimno (poniżej 10°)",
  rainy: "Deszczowo",
};

/** Pogoda z prognozy; bez prognozy: z miesiąca i szerokości geograficznej (przybliżenie). */
export function guessClimate(trip: Trip, forecast: DayForecast[]): Climate {
  if (forecast.length) {
    const avg = forecast.reduce((s, d) => s + (d.tMax + d.tMin) / 2, 0) / forecast.length;
    const rainy = forecast.filter((d) => (d.rain ?? 0) >= 60).length;
    if (rainy >= Math.ceil(forecast.length / 2)) return "rainy";
    return avg >= 20 ? "warm" : avg >= 9 ? "mild" : "cold";
  }
  const month = Number(trip.startDate.slice(5, 7));
  const south = (trip.lat ?? 50) < 0;
  const summer = south ? [12, 1, 2].includes(month) : [6, 7, 8].includes(month);
  const winter = south ? [6, 7, 8].includes(month) : [12, 1, 2].includes(month);
  const tropical = Math.abs(trip.lat ?? 50) < 23;
  if (tropical || (summer && Math.abs(trip.lat ?? 50) < 45)) return "warm";
  if (winter && Math.abs(trip.lat ?? 50) > 35) return "cold";
  return "mild";
}

type Row = [name: string, qty: number, cat: PackingCategory];

export function packingList(trip: Trip, climate: Climate): PackingItem[] {
  const days = Math.max(1, tripDates(trip.startDate, trip.endDate).length);
  const abroad = trip.countryCode && trip.countryCode !== "pl";
  const has = (i: string) => trip.interests.includes(i);
  const rows: Row[] = [
    [abroad ? "Paszport lub dowód osobisty" : "Dowód osobisty", 1, "documents"],
    ["Karta płatnicza i trochę gotówki", 1, "documents"],
    ["Rezerwacje i bilety (offline w telefonie)", 1, "documents"],
    ["Bielizna", Math.min(days + 1, 10), "clothes"],
    ["Skarpety", Math.min(days + 1, 10), "clothes"],
    ["Koszulki", Math.min(days + 1, 8), "clothes"],
    ["Spodnie", Math.max(1, Math.ceil(days / 3)), "clothes"],
    ["Piżama", 1, "clothes"],
    ["Wygodne buty do chodzenia", 1, "clothes"],
    ["Telefon i ładowarka", 1, "electronics"],
    ["Powerbank", 1, "electronics"],
    ["Słuchawki", 1, "electronics"],
    ["Szczoteczka i pasta do zębów", 1, "toiletries"],
    ["Kosmetyki w miniaturkach", 1, "toiletries"],
    ["Dezodorant", 1, "toiletries"],
    ["Leki przyjmowane na stałe", 1, "health"],
    ["Leki przeciwbólowe i plastry", 1, "health"],
    ["Mały plecak na dzień", 1, "gear"],
  ];
  if (abroad) {
    rows.push(["Karta EKUZ lub ubezpieczenie podróżne", 1, "documents"], ["Adapter do gniazdka (jeśli potrzebny)", 1, "electronics"]);
  }
  if (climate === "warm") {
    rows.push(["Okulary przeciwsłoneczne", 1, "gear"], ["Krem z filtrem", 1, "toiletries"], ["Czapka z daszkiem", 1, "clothes"], ["Butelka na wodę", 1, "gear"], ["Szorty", 2, "clothes"]);
  } else if (climate === "mild") {
    rows.push(["Bluza lub sweter", 1, "clothes"], ["Lekka kurtka", 1, "clothes"], ["Składany parasol", 1, "gear"]);
  } else if (climate === "cold") {
    rows.push(["Ciepła kurtka", 1, "clothes"], ["Czapka, szalik i rękawiczki", 1, "clothes"], ["Ciepły sweter", 2, "clothes"], ["Bielizna termiczna", Math.max(1, Math.ceil(days / 2)), "clothes"], ["Pomadka ochronna", 1, "toiletries"]);
  } else {
    rows.push(["Kurtka przeciwdeszczowa", 1, "clothes"], ["Nieprzemakalne buty", 1, "clothes"], ["Parasol", 1, "gear"], ["Pokrowiec na plecak", 1, "gear"]);
  }
  if (has("plaża")) rows.push(["Strój kąpielowy", 2, "clothes"], ["Ręcznik plażowy", 1, "gear"], ["Klapki", 1, "clothes"]);
  if (has("góry") || has("natura")) rows.push(["Buty trekkingowe", 1, "clothes"], ["Czołówka", 1, "gear"], ["Bidon lub termos", 1, "gear"]);
  if (has("nocne życie")) rows.push(["Coś eleganckiego na wieczór", 1, "clothes"]);
  if (has("z dziećmi")) rows.push(["Przekąski i zabawki na drogę", 1, "other"], ["Chusteczki nawilżane", 1, "toiletries"]);

  return rows.map(([name, qty, category]) => ({ id: uid("pack"), name, qty, category, packed: false }));
}
