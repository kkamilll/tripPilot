/** Fikcyjne podróże, wpisy i osoby do wersji demo. Daty liczone od dzisiaj, więc demo się nie starzeje. */
import { packingList } from "@/lib/packing";
import { addDays, todayIso } from "@/lib/util";
import { syncDays, trip as normalizeTrip } from "@/lib/validate";
import type { DiaryEntry, ItemKind, PhotoMeta, PlanItem, Trip, TripMeta, User } from "@/types/trip";

const DEMO_USER: User = { id: "usr_demo", name: "Ola", email: "ola@example.com" };
export const KRAKOW = "demo-krakow";
export const LISBON = "demo-lizbona";

/** Zdjęcia demo (rysunki) z src/demo/photos. */
const photo = (n: number) => `${String(n).padStart(32, "0")}.jpg`;
export const DEMO_PHOTOS = [1, 2, 3, 4, 5, 6].map(photo);

type Stop = [time: string, duration: number, title: string, kind: ItemKind, name: string, address: string, lat: number, lng: number, cost: number, note: string];

export interface City {
  name: string;
  country: string;
  countryCode: string;
  lat: number;
  lng: number;
  days: { title: string; stops: Stop[] }[];
}

export const CITIES: City[] = [
  {
    name: "Kraków", country: "Polska", countryCode: "pl", lat: 50.0617, lng: 19.9373,
    days: [
      { title: "Stare Miasto i Wawel", stops: [
        ["09:30", 60, "Kawa i śniadanie przy Rynku", "drink", "Rynek Główny", "Rynek Główny, Kraków", 50.0617, 19.9373, 70, "Hejnał z wieży mariackiej słychać o każdej pełnej godzinie."],
        ["10:45", 45, "Kościół Mariacki", "sight", "Kościół Mariacki", "plac Mariacki 5, Kraków", 50.0616, 19.9394, 36, "Ołtarz Wita Stwosza. Bilety kupisz naprzeciwko wejścia."],
        ["12:00", 150, "Zamek Królewski na Wawelu", "sight", "Zamek Królewski na Wawelu", "Wawel 5, Kraków", 50.0541, 19.9354, 98, "Bilety na komnaty najlepiej kupić wcześniej."],
        ["15:00", 75, "Obiad pod Wawelem", "food", "ulica Grodzka", "ul. Grodzka, Kraków", 50.0564, 19.9379, 130, "Pierogi i żurek."],
        ["17:00", 60, "Spacer Bulwarami Wiślanymi", "activity", "Bulwar Czerwieński", "Bulwar Czerwieński, Kraków", 50.0535, 19.9318, 0, "Najładniej przed zachodem słońca."],
      ] },
      { title: "Kazimierz i Podgórze", stops: [
        ["10:00", 60, "Stara Synagoga", "sight", "Stara Synagoga", "ul. Szeroka 24, Kraków", 50.0515, 19.9486, 36, "Najstarsza zachowana synagoga w Polsce."],
        ["11:30", 45, "Zapiekanka na placu Nowym", "food", "Plac Nowy", "plac Nowy, Kraków", 50.0519, 19.9449, 44, "Kolejka przy Okrąglaku idzie szybko."],
        ["13:00", 120, "Fabryka Schindlera", "sight", "Fabryka Emalia Oskara Schindlera", "ul. Lipowa 4, Kraków", 50.0474, 19.9617, 72, "Wejścia są na godzinę, rezerwuj online."],
        ["15:30", 75, "MOCAK", "sight", "Muzeum Sztuki Współczesnej MOCAK", "ul. Lipowa 4, Kraków", 50.0475, 19.9609, 50, "Tuż obok fabryki."],
        ["19:00", 90, "Kolacja na Kazimierzu", "food", "ulica Józefa", "ul. Józefa, Kraków", 50.0501, 19.9437, 180, "Zarezerwuj stolik na weekend."],
      ] },
      { title: "Kopiec i widoki", stops: [
        ["10:00", 25, "Autobus na kopiec", "transport", "Salwator", "ul. Kościuszki, Kraków", 50.0533, 19.9147, 12, "Z Salwatora dojdziesz też pieszo w pół godziny."],
        ["10:30", 90, "Kopiec Kościuszki", "activity", "Kopiec Kościuszki", "al. Waszyngtona 1, Kraków", 50.0549, 19.8933, 48, "Przy dobrej pogodzie widać Tatry."],
        ["13:00", 75, "Obiad przy Błoniach", "food", "Błonia Krakowskie", "al. 3 Maja, Kraków", 50.0598, 19.9097, 110, ""],
        ["15:00", 60, "Barbakan i Planty", "sight", "Barbakan", "ul. Basztowa, Kraków", 50.0655, 19.9417, 0, "Koniec trasy blisko dworca."],
      ] },
    ],
  },
  {
    name: "Lizbona", country: "Portugalia", countryCode: "pt", lat: 38.7139, lng: -9.1394,
    days: [
      { title: "Alfama i punkty widokowe", stops: [
        ["10:00", 90, "Zamek św. Jerzego", "sight", "Castelo de São Jorge", "R. de Santa Cruz do Castelo, Lisboa", 38.7139, -9.1335, 30, "Na murach spacerują pawie."],
        ["12:00", 30, "Miradouro das Portas do Sol", "sight", "Miradouro das Portas do Sol", "Largo Portas do Sol, Lisboa", 38.7125, -9.1302, 0, "Widok na dachy Alfamy i Tag."],
        ["13:00", 75, "Obiad w Alfamie", "food", "Alfama", "Alfama, Lisboa", 38.7118, -9.1287, 38, "Grillowane sardynki."],
        ["18:30", 60, "Zachód słońca na wzgórzu", "activity", "Miradouro da Senhora do Monte", "Largo Monte, Lisboa", 38.719, -9.1326, 0, "Najwyższy punkt widokowy w okolicy."],
      ] },
      { title: "Belém nad Tagiem", stops: [
        ["09:30", 90, "Klasztor Hieronimitów", "sight", "Mosteiro dos Jerónimos", "Praça do Império, Lisboa", 38.6979, -9.2068, 36, "Przyjdź na otwarcie, potem robi się tłoczno."],
        ["11:15", 40, "Pastéis de Belém", "drink", "Pastéis de Belém", "R. de Belém 84-92, Lisboa", 38.6975, -9.2032, 9, "Posyp cynamonem."],
        ["12:30", 60, "Torre de Belém", "sight", "Torre de Belém", "Av. Brasília, Lisboa", 38.6916, -9.216, 0, "Z zewnątrz wystarczy."],
        ["15:00", 90, "MAAT", "sight", "MAAT", "Av. Brasília, Lisboa", 38.6959, -9.1948, 22, "Na dach można wejść za darmo."],
      ] },
      { title: "Cascais i ocean", stops: [
        ["10:00", 40, "Pociąg do Cascais", "transport", "Cais do Sodré", "Cais do Sodré, Lisboa", 38.7061, -9.1443, 10, "Siądź po lewej stronie, jedzie wzdłuż wody."],
        ["11:00", 180, "Plaża", "activity", "Praia da Rainha", "Cascais", 38.6978, -9.4205, 0, ""],
        ["19:30", 90, "Kolacja w hali targowej", "food", "Mercado da Ribeira", "Av. 24 de Julho 49, Lisboa", 38.707, -9.1459, 50, "Każdy wybiera coś innego."],
      ] },
    ],
  },
];

export const planItems = (stops: Stop[], prefix: string): PlanItem[] =>
  stops.map(([time, duration, title, kind, name, address, lat, lng, cost, note], i) => ({
    id: `${prefix}-${i}`, time, duration, title, kind, place: { name, address, lat, lng }, note, cost,
  }));

function makeTrip(id: string, city: City, start: string, planned: number, rest: Partial<Trip>): Trip {
  const end = addDays(start, 2);
  const days = syncDays([], start, end).map((d, i) =>
    i < planned ? { ...d, title: city.days[i].title, items: planItems(city.days[i].stops, `${id}-${i}`) } : d
  );
  const { name: destination, country, countryCode, lat, lng } = city;
  return normalizeTrip({ destination, country, countryCode, lat, lng, startDate: start, endDate: end, travelers: 2, days, ...rest, id })!;
}

export interface DemoState {
  user: User;
  trips: { trip: Trip; meta: TripMeta }[];
  entries: DiaryEntry[];
  photos: Record<string, PhotoMeta>;
}

export function seed(): DemoState {
  const [krakow, lisbon] = CITIES;
  const soon = addDays(todayIso(), 5);
  const past = addDays(todayIso(), -40);
  const owner = { id: DEMO_USER.id, name: DEMO_USER.name };

  const a = makeTrip(KRAKOW, krakow, soon, 2, {
    title: "Weekend w Krakowie", currency: "PLN", budget: 2500, interests: ["zabytki", "jedzenie", "historia"], notes: "Pociąg przyjeżdża o 9:05, nocleg na Kazimierzu.",
    expenses: [
      { id: "exp-1", title: "Nocleg, 2 noce", amount: 620, currency: "PLN", category: "stay", date: todayIso(), paidBy: "Ola" },
      { id: "exp-2", title: "Bilety na pociąg", amount: 236, currency: "PLN", category: "transport", date: todayIso(), paidBy: "Marek" },
      { id: "exp-3", title: "Bilety na Wawel", amount: 98, currency: "PLN", category: "tickets", date: todayIso(), paidBy: "Ola" },
    ],
  });
  a.packing = packingList(a, "mild").map((p, i) => ({ ...p, packed: i % 4 === 0 }));
  const b = makeTrip(LISBON, lisbon, past, 3, {
    title: "Lizbona we dwoje", currency: "EUR", budget: 900, interests: ["widoki", "plaża", "jedzenie"],
    expenses: [
      { id: "exp-4", title: "Loty", amount: 1180, currency: "PLN", category: "transport", date: past, paidBy: "Marek" },
      { id: "exp-5", title: "Apartament w Alfamie", amount: 270, currency: "EUR", category: "stay", date: past, paidBy: "Ola" },
    ],
  });

  const entry = (n: number, day: number, title: string, text: string, stop: [number, number], mood: number, photos: number[]): DiaryEntry => {
    const [, , , , name, address, lat, lng] = lisbon.days[stop[0]].stops[stop[1]];
    const at = `${addDays(past, day)}T20:0${n}:00.000Z`;
    return { id: `demo-wpis-${n}`, date: addDays(past, day), title, text, place: { name, address, lat, lng }, mood, tripId: LISBON, photos: photos.map(photo), createdAt: at, updatedAt: at };
  };
  const gps = (day: number, time: string, [d, s]: [number, number]): PhotoMeta => {
    const stop = lisbon.days[d].stops[s];
    return { takenAt: `${addDays(past, day)}T${time}:00`, lat: stop[6], lng: stop[7] };
  };
  return {
    user: DEMO_USER,
    trips: [
      { trip: a, meta: { role: "owner", owner, members: [{ id: "usr_marek", name: "Marek" }], invite: null, rev: 1 } },
      { trip: b, meta: { role: "owner", owner, members: [], invite: null, rev: 1 } },
    ],
    entries: [
      entry(3, 2, "Ocean", "Woda lodowata, ale i tak weszliśmy. Wracaliśmy pociągiem z piaskiem w butach.", [2, 1], 5, [5]),
      entry(2, 1, "Dzień w Belém", "Najpierw klasztor, potem babeczki prosto z pieca. Zjedliśmy po trzy.", [1, 1], 4, [3, 4, 6]),
      entry(1, 0, "Pierwszy wieczór", "Żółty tramwaj, strome uliczki i zachód słońca ze wzgórza. Ktoś grał na gitarze.", [0, 3], 5, [1, 2]),
    ],
    photos: {
      [photo(1)]: gps(0, "12:20", [0, 1]),
      [photo(2)]: gps(0, "18:50", [0, 3]),
      [photo(3)]: gps(1, "11:25", [1, 1]),
      [photo(4)]: gps(1, "12:40", [1, 2]),
      [photo(6)]: gps(1, "15:10", [1, 3]),
      [photo(5)]: gps(2, "11:30", [2, 1]),
    },
  };
}
