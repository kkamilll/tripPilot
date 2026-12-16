/**
 * Gotowe dane dla popularnych miast: sprawdzone atrakcje z pinezkami, dzienny budżet i porady.
 * Dla pozostałych miejsc planer korzysta z Wikipedii (lib/api/wikipedia.ts).
 */
import type { ActivityCategory, CurrencyCode, TripType, WeatherType } from "@/types/trip";

export interface DestinationPreset {
  name: string;
  country: string;
  lat: number;
  lng: number;
  currency: CurrencyCode;
  dailyBudgetPerPerson: number; // in destination currency
  defaultWeather: WeatherType;
  defaultType: TripType;
  emoji: string;
  spots: {
    title: string;
    location: string;
    lat: number;
    lng: number;
    category: ActivityCategory;
    estimatedCost: number;
    notes: string;
  }[];
  tips: string[];
}

export const DESTINATION_PRESETS: DestinationPreset[] = [
  {
    name: "Rzym",
    country: "Włochy",
    lat: 41.9028,
    lng: 12.4964,
    currency: "EUR",
    dailyBudgetPerPerson: 115,
    defaultWeather: "warm",
    defaultType: "city-break",
    emoji: "🏛️",
    spots: [
      {
        title: "Koloseum i Forum Romanum",
        location: "Piazza del Colosseo",
        lat: 41.8902,
        lng: 12.4922,
        category: "sightseeing",
        estimatedCost: 18,
        notes: "Warto kupić bilet online z wyprzedzeniem na poranną godzinę.",
      },
      {
        title: "Fontanna di Trevi i spacer po centrum",
        location: "Piazza di Trevi",
        lat: 41.9009,
        lng: 12.4833,
        category: "sightseeing",
        estimatedCost: 0,
        notes: "Najmniej ludzi wcześnie rano albo późnym wieczorem.",
      },
      {
        title: "Obiad na Zatybrzu (Trastevere)",
        location: "Trastevere",
        lat: 41.8897,
        lng: 12.4694,
        category: "food",
        estimatedCost: 26,
        notes: "Spróbuj cacio e pepe albo carbonary oraz tiramisu.",
      },
      {
        title: "Muzea Watykańskie i Bazylika św. Piotra",
        location: "Watykan",
        lat: 41.9022,
        lng: 12.4539,
        category: "sightseeing",
        estimatedCost: 25,
        notes: "Pamiętaj o zakrytych ramionach i kolanach.",
      },
      {
        title: "Panteon i Piazza Navona",
        location: "Piazza della Rotonda",
        lat: 41.8986,
        lng: 12.4769,
        category: "sightseeing",
        estimatedCost: 5,
        notes: "Kawa w pobliskiej Sant'Eustachio Il Caffè.",
      },
      {
        title: "Zachód słońca w Villa Borghese (Pincio)",
        location: "Terrazza del Pincio",
        lat: 41.9114,
        lng: 12.4785,
        category: "activity",
        estimatedCost: 0,
        notes: "Świetny punkt widokowy na Piazza del Popolo i Watykan.",
      },
    ],
    tips: [
      "W Rzymie darmowe źródełka z pitną wodą (nasoni) są co kilkaset metrów — weź butelkę wielorazową.",
      "Bilet 24h/48h/72h na metro i autobusy ATAC kupisz zbliżeniowo kartą w bramkach (Tap&Go).",
      "Coperto w restauracji to standard (2–4 EUR), a napiwek nie jest obowiązkowy.",
    ],
  },
  {
    name: "Barcelona",
    country: "Hiszpania",
    lat: 41.3874,
    lng: 2.1686,
    currency: "EUR",
    dailyBudgetPerPerson: 120,
    defaultWeather: "warm",
    defaultType: "city-break",
    emoji: "🌴",
    spots: [
      {
        title: "Sagrada Família",
        location: "Carrer de Mallorca, 401",
        lat: 41.4036,
        lng: 2.1744,
        category: "sightseeing",
        estimatedCost: 26,
        notes: "Bilet kup minimum tydzień wcześniej! Najlepsze światło po południu.",
      },
      {
        title: "Park Güell",
        location: "Gràcia",
        lat: 41.4145,
        lng: 2.1527,
        category: "sightseeing",
        estimatedCost: 10,
        notes: "Wejście na konkretną godzinę, świetna panorama miasta.",
      },
      {
        title: "Tapas na targu La Boqueria i Barri Gòtic",
        location: "La Rambla 91",
        lat: 41.3817,
        lng: 2.1716,
        category: "food",
        estimatedCost: 22,
        notes: "Świeże soki i owoce morza, a potem spacer po Dzielnicy Gotyckiej.",
      },
      {
        title: "Plaża Barceloneta i port",
        location: "Barceloneta",
        lat: 41.3784,
        lng: 2.1925,
        category: "activity",
        estimatedCost: 0,
        notes: "Relaks nad morzem i spacer promenadą.",
      },
      {
        title: "Casa Batlló i Passeig de Gràcia",
        location: "Passeig de Gràcia 43",
        lat: 41.3917,
        lng: 2.1649,
        category: "sightseeing",
        estimatedCost: 29,
        notes: "Architektura Gaudiego w sercu Eixample.",
      },
      {
        title: "Zachód słońca na Bunkers del Carmel",
        location: "Turó de la Rovira",
        lat: 41.4193,
        lng: 2.1617,
        category: "activity",
        estimatedCost: 0,
        notes: "Najlepszy widok 360° na Barcelonę.",
      },
    ],
    tips: [
      "Karta T-Casual (10 przejazdów metrem/autobusem) bardzo się opłaca przy zwiedzaniu.",
      "Uważaj na kieszonkowców na La Rambli i w metrze — trzymaj telefon i portfel z przodu.",
      "Kolację w Hiszpanii je się późno — dobre restauracje otwierają się często dopiero ok. 20:00.",
    ],
  },
  {
    name: "Zakopane",
    country: "Polska",
    lat: 49.2992,
    lng: 19.9496,
    currency: "PLN",
    dailyBudgetPerPerson: 260,
    defaultWeather: "cold",
    defaultType: "mountains",
    emoji: "⛰️",
    spots: [
      {
        title: "Wędrówka nad Morskie Oko / Czarny Staw",
        location: "Palenica Białczańska",
        lat: 49.2014,
        lng: 20.0711,
        category: "activity",
        estimatedCost: 55,
        notes: "Zarezerwuj parking online dzień wcześniej i wyrusz przed 7:30.",
      },
      {
        title: "Wjazd na Kasprowy Wierch",
        location: "Kuźnice",
        lat: 49.2323,
        lng: 19.9817,
        category: "sightseeing",
        estimatedCost: 139,
        notes: "Weź cieplejszą warstwę — na górze bywa 10°C chłodniej.",
      },
      {
        title: "Obiad w karczmie góralskiej",
        location: "Krupówki",
        lat: 49.2951,
        lng: 19.9519,
        category: "food",
        estimatedCost: 85,
        notes: "Kwaśnica, moskole i oscypek z żurawiną.",
      },
      {
        title: "Dolina Kościeliska i Jaskinia Mroźna",
        location: "Kiry",
        lat: 49.2775,
        lng: 19.8691,
        category: "activity",
        estimatedCost: 20,
        notes: "Łagodna, malownicza trasa z opcjonalnym odbiciem nad Smreczyński Staw.",
      },
      {
        title: "Relaks w Termach Chochołowskich",
        location: "Chochołów",
        lat: 49.3652,
        lng: 19.8181,
        category: "activity",
        estimatedCost: 115,
        notes: "Idealne po dniu na szlaku.",
      },
    ],
    tips: [
      "Sprawdź komunikaty TPN i pogodę przed wyjściem na szlak — w Tatrach pogoda zmienia się błyskawicznie.",
      "Zapisz numer ratunkowy TOPR: 985 lub aplikację Ratunek.",
      "W sezonie bilety na kolejkę na Kasprowy i parking na Palenicy kupuj z wyprzedzeniem online.",
    ],
  },
  {
    name: "Lizbona",
    country: "Portugalia",
    lat: 38.7223,
    lng: -9.1393,
    currency: "EUR",
    dailyBudgetPerPerson: 95,
    defaultWeather: "mild",
    defaultType: "city-break",
    emoji: "🚋",
    spots: [
      {
        title: "Przejazd tramwajem 28 i Alfama",
        location: "Alfama",
        lat: 38.7117,
        lng: -9.1303,
        category: "sightseeing",
        estimatedCost: 4,
        notes: "Wąskie uliczki, azulejos i punkty widokowe Miradouro.",
      },
      {
        title: "Wieża Belém i Pastéis de Belém",
        location: "Belém",
        lat: 38.6916,
        lng: -9.216,
        category: "food",
        estimatedCost: 15,
        notes: "Kultowe babeczki budyniowe z cynamonem prosto z pieca.",
      },
      {
        title: "Time Out Market (kolacja)",
        location: "Cais do Sodré",
        lat: 38.7071,
        lng: -9.1459,
        category: "food",
        estimatedCost: 22,
        notes: "Hala gastronomiczna z najlepszymi szefami kuchni w mieście.",
      },
      {
        title: "Wycieczka pociągiem do Sintry",
        location: "Sintra (Palácio da Pena)",
        lat: 38.7876,
        lng: -9.3906,
        category: "sightseeing",
        estimatedCost: 24,
        notes: "40 min pociągiem z dworca Rossio — bajkowe pałace na wzgórzach.",
      },
      {
        title: "Zachód słońca na Miradouro de Santa Catarina",
        location: "Bairro Alto",
        lat: 38.7097,
        lng: -9.1476,
        category: "activity",
        estimatedCost: 6,
        notes: "Muzyka na żywo i widok na most 25 Kwietnia.",
      },
    ],
    tips: [
      "Lizbona leży na siedmiu wzgórzach — wygodne buty z dobrą podeszwą na śliski bruk to podstawa.",
      "Karta Navegante (zapping) działa w metrze, tramwajach, windach i pociągach do Sintry.",
      "Wieczorem nad oceanem potrafi mocno wiać — zabierz lekką wiatrówkę.",
    ],
  },
  {
    name: "Tokio",
    country: "Japonia",
    lat: 35.6762,
    lng: 139.6503,
    currency: "JPY",
    dailyBudgetPerPerson: 16000,
    defaultWeather: "mild",
    defaultType: "city-break",
    emoji: "🗼",
    spots: [
      {
        title: "Świątynia Sensō-ji w Asakusa",
        location: "Asakusa",
        lat: 35.7148,
        lng: 139.7967,
        category: "sightseeing",
        estimatedCost: 0,
        notes: "Najstarsza świątynia w Tokio i ulica z przekąskami Nakamise.",
      },
      {
        title: "Skrzyżowanie Shibuya i Shibuya Sky",
        location: "Shibuya",
        lat: 35.6595,
        lng: 139.7004,
        category: "sightseeing",
        estimatedCost: 2500,
        notes: "Bilet na zachód słońca rezerwuj z 2–3 tygodniowym wyprzedzeniem.",
      },
      {
        title: "Ramen i izakaya w Shinjuku (Omoide Yokocho)",
        location: "Shinjuku",
        lat: 35.693,
        lng: 139.6995,
        category: "food",
        estimatedCost: 2800,
        notes: "Klimatyczne wąskie uliczki z yakitori i ramenem.",
      },
      {
        title: "teamLab Planets",
        location: "Toyosu",
        lat: 35.6491,
        lng: 139.7898,
        category: "activity",
        estimatedCost: 4200,
        notes: "Interaktywne muzeum sztuki cyfrowej — podwiń nogawki!",
      },
      {
        title: "Świątynia Meiji i dzielnica Harajuku",
        location: "Shibuya / Harajuku",
        lat: 35.6764,
        lng: 139.6993,
        category: "sightseeing",
        estimatedCost: 0,
        notes: "Spokojny las w środku metropolii, tuż obok kolorowej Takeshita Street.",
      },
    ],
    tips: [
      "Dodaj wirtualną kartę Suica/Pasmo w Apple Wallet lub kup Welcome Suica na lotnisku.",
      "W Japonii nie zostawia się napiwków, a śmieci często nosi się ze sobą do hotelu.",
      "Kup eSIM przed wylotem — Google Maps świetnie prowadzi przez przesiadki w tokijskim metrze.",
    ],
  },
  {
    name: "Praga",
    country: "Czechy",
    lat: 50.0755,
    lng: 14.4378,
    currency: "CZK",
    dailyBudgetPerPerson: 2200,
    defaultWeather: "mild",
    defaultType: "city-break",
    emoji: "🌉",
    spots: [
      {
        title: "Most Karola i Stare Miasto",
        location: "Karlův most",
        lat: 50.0865,
        lng: 14.4114,
        category: "sightseeing",
        estimatedCost: 0,
        notes: "Warto przejść o wschodzie słońca, zanim pojawią się tłumy.",
      },
      {
        title: "Zamek Praski i Złota Uliczka",
        location: "Hradčany",
        lat: 50.0911,
        lng: 14.4016,
        category: "sightseeing",
        estimatedCost: 450,
        notes: "Katedra św. Wita i panorama miasta z ogrodów zamkowych.",
      },
      {
        title: "Czeski obiad (svíčková / smażony ser)",
        location: "Malá Strana",
        lat: 50.0882,
        lng: 14.4038,
        category: "food",
        estimatedCost: 420,
        notes: "Unikaj lokali przy samym Rynku, wybierz boczną uliczkę.",
      },
      {
        title: "Wzgórze Petřín i wieża widokowa",
        location: "Petřín",
        lat: 50.0835,
        lng: 14.3951,
        category: "activity",
        estimatedCost: 220,
        notes: "Spacer przez park i widok na całą Pragę.",
      },
    ],
    tips: [
      "Płać kartą w CZK (zawsze odrzucaj przewalutowanie DCC w terminalu).",
      "Komunikacja miejska PID jest punktualna — bilet 24h lub 72h kupisz w aplikacji PID Lítačka.",
    ],
  },
];

/** Dopasowanie wyłącznie po nazwie miasta (nie kraju), np. „Mediolan” nie dostanie danych Rzymu. */
export function findPreset(query: string): DestinationPreset | undefined {
  const q = query.toLowerCase().trim();
  if (q.length < 3) return undefined;
  return DESTINATION_PRESETS.find((p) => {
    const name = p.name.toLowerCase();
    return name === q || new RegExp(`(^|[^\\p{L}])${name}([^\\p{L}]|$)`, "u").test(q);
  });
}
