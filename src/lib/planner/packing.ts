/** Lista pakowania dopasowana do długości, pogody i stylu wyjazdu. */
import { isAbroad, tripDays, uid } from "@/lib/util";
import type { PackingCategory, PackingItem, Trip } from "@/types/trip";

type Row = [name: string, qty: number, cat: PackingCategory, essential?: boolean];

export function packingList(trip: Trip): PackingItem[] {
  const days = tripDays(trip);
  const abroad = isAbroad(trip);
  const rows: Row[] = [
    [abroad ? "Paszport lub dowód osobisty" : "Dowód osobisty", 1, "documents", true],
    ["Karta płatnicza i trochę gotówki", 1, "documents", true],
    ["Potwierdzenia rezerwacji (offline w telefonie)", 1, "documents", true],
    ["Bielizna", days + 1, "clothes", true],
    ["Skarpety", days + 1, "clothes", true],
    ["Koszulki", Math.min(days + 1, 8), "clothes", true],
    ["Spodnie lub szorty", Math.max(1, Math.ceil(days / 3)), "clothes"],
    ["Piżama", 1, "clothes"],
    ["Wygodne buty do chodzenia", 1, "clothes", true],
    ["Telefon i ładowarka", 1, "electronics", true],
    ["Powerbank z kablem", 1, "electronics", true],
    ["Słuchawki", 1, "electronics"],
    ["Szczoteczka i pasta do zębów", 1, "toiletries", true],
    ["Kosmetyki w miniaturkach", 1, "toiletries"],
    ["Dezodorant", 1, "toiletries"],
    ["Leki przyjmowane na stałe", 1, "health", true],
    ["Leki przeciwbólowe i plastry", 1, "health"],
  ];
  if (abroad) {
    rows.push(
      ["Karta EKUZ lub ubezpieczenie podróżne", 1, "documents", true],
      ["Karta wielowalutowa", 1, "documents"],
      ["Adapter do gniazdka (jeśli potrzebny)", 1, "electronics"]
    );
  }

  switch (trip.weather) {
    case "warm":
      rows.push(
        ["Okulary przeciwsłoneczne", 1, "gear", true],
        ["Krem z filtrem SPF 30/50", 1, "toiletries", true],
        ["Czapka z daszkiem lub kapelusz", 1, "clothes"],
        ["Butelka wielorazowa", 1, "gear"]
      );
      break;
    case "mild":
      rows.push(["Bluza lub sweter na wieczór", 1, "clothes"], ["Lekka kurtka", 1, "clothes"], ["Składany parasol", 1, "gear"]);
      break;
    case "rainy":
      rows.push(
        ["Kurtka przeciwdeszczowa", 1, "clothes", true],
        ["Wodoodporne buty", 1, "clothes", true],
        ["Parasol", 1, "gear"],
        ["Pokrowiec na plecak", 1, "gear"]
      );
      break;
    case "cold":
    case "snowy":
      rows.push(
        ["Ciepła kurtka", 1, "clothes", true],
        ["Czapka, szalik i rękawiczki", 1, "clothes", true],
        ["Bielizna termoaktywna", Math.max(1, Math.ceil(days / 2)), "clothes"],
        ["Polar lub ciepły sweter", 2, "clothes"],
        ["Krem ochronny i pomadka", 1, "toiletries"]
      );
  }

  switch (trip.tripType) {
    case "beach":
      rows.push(
        ["Strój kąpielowy", 2, "clothes", true],
        ["Ręcznik plażowy", 1, "gear", true],
        ["Klapki lub sandały", 1, "clothes"],
        ["Wodoodporne etui na telefon", 1, "gear"]
      );
      break;
    case "mountains":
      rows.push(
        ["Buty trekkingowe", 1, "clothes", true],
        ["Plecak dzienny 20–30 l", 1, "gear", true],
        ["Czołówka", 1, "gear", true],
        ["Termos lub bidon", 1, "gear"],
        ["Folia NRC i bandaż elastyczny", 1, "health"],
        ["Kijki trekkingowe", 1, "gear"]
      );
      break;
    case "winter":
      rows.push(
        ["Gogle i kask", 1, "gear", true],
        ["Spodnie narciarskie i rękawice", 1, "clothes", true],
        ["Skarpety narciarskie", days, "clothes"]
      );
      break;
    case "roadtrip":
      rows.push(
        ["Prawo jazdy i dokumenty auta", 1, "documents", true],
        ["Uchwyt na telefon i ładowarka samochodowa", 1, "electronics", true],
        ["Mapy i playlisty offline", 1, "electronics"],
        ["Winiety / opłaty drogowe", 1, "documents"]
      );
      break;
    case "business":
      rows.push(
        ["Laptop z zasilaczem", 1, "electronics", true],
        ["Strój służbowy", Math.min(days, 3), "clothes", true],
        ["Notes i wizytówki", 1, "other"]
      );
      break;
    default:
      rows.push(["Mały plecak miejski lub nerka", 1, "gear", true], ["Torba materiałowa", 1, "gear"]);
  }

  return rows.map(([name, quantity, category, essential]) => ({
    id: uid("pack"),
    name,
    quantity,
    category,
    packed: false,
    ...(essential ? { essential: true } : {}),
  }));
}

/** Pozycje z wygenerowanej listy, których jeszcze nie ma w podróży. */
export function missingPacking(trip: Trip): PackingItem[] {
  const have = new Set(trip.packing.map((p) => p.name.toLowerCase()));
  return packingList(trip).filter((p) => !have.has(p.name.toLowerCase()));
}
