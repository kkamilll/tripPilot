/**
 * Plan dnia od AI (Gemini), sprawdzony na mapie.
 *
 * 1. Gemini dostaje cel, daty (z dniem tygodnia), tempo, zainteresowania, budżet i życzenia
 *    podróżnych, a zwraca JSON w ustalonym schemacie: konkretne miejsca z nazwą, adresem,
 *    godziną, czasem trwania i kosztem na osobę (w EUR).
 * 2. Każde miejsce szukamy w OpenStreetMap w okolicy celu podróży. Znalezione dostaje pinezkę;
 *    nieznalezione zostaje w planie z oznaczeniem „sprawdź”, bez zmyślonych współrzędnych.
 * 3. Koszty przeliczamy na walutę podróży (kursy NBP) i mnożymy przez liczbę osób.
 */
import "server-only";
import { generateJson, AiError } from "@/server/gemini";
import { getRates, searchPlaces, type GeoResult } from "@/server/external";
import { BUDGET_LEVELS, ITEM_KINDS, PACES } from "@/lib/catalog";
import { convert } from "@/lib/money";
import { num, text } from "@/lib/validate";
import { distanceKm, uid, weekdayName } from "@/lib/util";
import type { Day, ItemKind, PlanItem, Trip } from "@/types/trip";

export const MAX_DAYS_PER_CALL = 4;

const ITEMS_PER_DAY: Record<Trip["pace"], string> = { relaxed: "4–5", normal: "6–7", intense: "8–9" };

const SCHEMA = {
  type: "OBJECT",
  properties: {
    days: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          date: { type: "STRING", description: "Data dnia w formacie RRRR-MM-DD" },
          title: { type: "STRING", description: "Krótki temat dnia, np. „Stare Miasto i Kazimierz”" },
          items: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                time: { type: "STRING", description: "Godzina rozpoczęcia HH:MM" },
                durationMin: { type: "INTEGER", description: "Czas trwania w minutach" },
                title: { type: "STRING", description: "Co robimy, np. „Obiad w Pod Aniołami”" },
                kind: { type: "STRING", enum: Object.keys(ITEM_KINDS) },
                placeName: { type: "STRING", description: "Dokładna, oficjalna nazwa miejsca (pusta dla przejazdów)" },
                address: { type: "STRING", description: "Ulica z numerem i miasto" },
                costPerPersonEur: { type: "NUMBER", description: "Typowy koszt na osobę w EUR (bilet, posiłek); 0 jeśli darmowe" },
                note: { type: "STRING", description: "1–2 zdania: dlaczego warto, co zamówić/zobaczyć, praktyczna wskazówka (rezerwacja, bilety online, dojazd)" },
              },
              required: ["time", "durationMin", "title", "kind", "placeName", "address", "costPerPersonEur", "note"],
            },
          },
        },
        required: ["date", "title", "items"],
      },
    },
  },
  required: ["days"],
};

const SYSTEM = `Jesteś doświadczonym przewodnikiem i planistą podróży. Układasz kompletne, realistyczne plany dnia po polsku.
Zasady:
- Tylko prawdziwe, istniejące i obecnie działające miejsca. Podawaj ich dokładne oficjalne nazwy i adresy, tak jak w Mapach Google lub OpenStreetMap. Nie wymyślaj miejsc.
- Każdy dzień skupia się na jednej lub dwóch sąsiednich dzielnicach, a kolejne punkty leżą blisko siebie (spacer do ~20 minut). Jeśli trzeba podjechać, dodaj punkt typu "transport" z konkretną linią lub sposobem dojazdu i ceną biletu.
- Każdy dzień ma obiad i kolację w konkretnych, dobrze ocenianych lokalach z lokalną kuchnią (kind "food"), dopasowanych do budżetu. Można dodać śniadanie lub kawę (kind "drink").
- Godziny są realistyczne: uwzględnij godziny otwarcia, dzień tygodnia (wiele muzeów jest zamkniętych w poniedziałki), czas przejścia między punktami i przerwy. Punkty nie nakładają się na siebie.
- W notatce podaj konkret: co zobaczyć lub zamówić, czy trzeba rezerwować, czy kupić bilet online, ile czasu przeznaczyć.
- Nie powtarzaj miejsc, które już są w planie innych dni.`;

function buildPrompt(trip: Trip, dates: string[], wishes: string, avoid: string[]): string {
  const lines = [
    `Cel: ${trip.destination}${trip.country ? `, ${trip.country}` : ""}.`,
    `Liczba osób: ${trip.travelers}. Budżet: ${BUDGET_LEVELS[trip.budgetLevel].toLowerCase()}.`,
    `Tempo: ${PACES[trip.pace].label.toLowerCase()}: ${ITEMS_PER_DAY[trip.pace]} punktów dziennie (razem z posiłkami).`,
    trip.interests.length ? `Zainteresowania: ${trip.interests.join(", ")}.` : "",
    trip.notes ? `Notatki podróżnych (godziny przylotu, nocleg itp.): ${trip.notes.slice(0, 1500)}` : "",
    wishes ? `Dodatkowe życzenia do tego planu: ${wishes}` : "",
    avoid.length ? `Już zaplanowane w innych dniach (nie powtarzaj): ${avoid.slice(0, 80).join("; ")}.` : "",
    `Zaplanuj te dni (cały wyjazd trwa od ${trip.startDate} do ${trip.endDate}):`,
    ...dates.map((d) => `- ${d} (${weekdayName(d)})${d === trip.startDate ? ": pierwszy dzień wyjazdu" : ""}${d === trip.endDate ? ": ostatni dzień wyjazdu" : ""}`),
  ];
  return lines.filter(Boolean).join("\n");
}

type RawItem = Record<string, unknown>;

async function locate(name: string, address: string, center: { lat: number; lng: number }): Promise<GeoResult | null> {
  const close = (r: GeoResult) => distanceKm(center, r) < 80;
  const queries = [name, address && `${name}, ${address}`, address].filter(Boolean) as string[];
  for (const q of queries.slice(0, 2)) {
    try {
      const hit = (await searchPlaces(q, { near: center, span: 0.7, bounded: true, limit: 3 })).find(close);
      if (hit) return hit;
    } catch {
      // Nominatim chwilowo niedostępny: miejsce zostanie oznaczone do sprawdzenia
    }
  }
  return null;
}

/** Środek celu podróży (z podróży albo wyszukany). */
export async function destinationCenter(trip: Trip): Promise<{ lat: number; lng: number }> {
  if (trip.lat !== null && trip.lng !== null) return { lat: trip.lat, lng: trip.lng };
  const hit = (await searchPlaces(`${trip.destination}${trip.country ? `, ${trip.country}` : ""}`, { limit: 1 }))[0];
  if (!hit) throw new AiError("Nie znaleziono celu podróży na mapie. Wybierz go z listy w ustawieniach podróży.", 422);
  return hit;
}

/** Nowe dni planu dla podanych dat. */
export async function planDays(trip: Trip, dates: string[], wishes: string): Promise<Day[]> {
  const center = await destinationCenter(trip);
  const avoid = trip.days.filter((d) => !dates.includes(d.date)).flatMap((d) => d.items.map((i) => i.place?.name || i.title));
  const raw = (await generateJson(SYSTEM, buildPrompt(trip, dates, text(wishes, 500), avoid), SCHEMA)) as { days?: unknown };
  const rawDays = Array.isArray(raw?.days) ? (raw.days as Record<string, unknown>[]) : [];
  if (!rawDays.length) throw new AiError("Gemini nie zwróciło planu. Spróbuj ponownie.");
  const { rates } = await getRates();
  const toTripCurrency = (eur: number) => Math.round(convert(eur * trip.travelers, "EUR", trip.currency, rates));

  const out: Day[] = [];
  for (const [i, date] of dates.entries()) {
    const src = rawDays.find((d) => d?.date === date) ?? rawDays[i];
    if (!src) {
      out.push({ date, title: "", items: [] });
      continue;
    }
    const items: PlanItem[] = [];
    for (const it of (Array.isArray(src.items) ? src.items : []).slice(0, 15) as RawItem[]) {
      const title = text(it.title, 120);
      if (!title) continue;
      const kind = (Object.keys(ITEM_KINDS).includes(String(it.kind)) ? it.kind : "other") as ItemKind;
      const placeName = text(it.placeName, 120);
      const address = text(it.address, 200);
      const time = typeof it.time === "string" && /^([01]?\d|2[0-3]):[0-5]\d$/.test(it.time) ? it.time.padStart(5, "0") : "";
      const item: PlanItem = {
        id: uid("item"),
        time,
        duration: Math.round(num(it.durationMin, 0, 720, 0)),
        title,
        kind,
        place: null,
        note: text(it.note, 600),
        cost: toTripCurrency(num(it.costPerPersonEur, 0, 5000, 0)),
      };
      if (placeName) {
        const hit = await locate(placeName, address, center);
        // Współrzędne z mapy, adres czytelniejszy od AI (OSM często podaje go niepełny).
        if (hit) item.place = { name: placeName, address: address || hit.address, lat: hit.lat, lng: hit.lng };
        else {
          item.unverified = true;
          if (address && !item.note.includes(address)) item.note = `${item.note}${item.note ? " " : ""}Adres wg AI: ${address}.`.slice(0, 700);
        }
      }
      items.push(item);
    }
    items.sort((a, b) => a.time.localeCompare(b.time));
    out.push({ date, title: text(src.title, 120), items });
  }
  return out;
}
