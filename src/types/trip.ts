/**
 * Model danych TripPilot.
 * Kształt rekordów jest zgodny z wcześniejszymi wersjami aplikacji — zapisane w przeglądarce
 * podróże i pliki kopii zapasowej (JSON) wczytują się bez migracji.
 */

export type TripType = "city-break" | "beach" | "mountains" | "roadtrip" | "winter" | "business";
export type WeatherType = "warm" | "mild" | "cold" | "rainy" | "snowy";
export type TripStatus = "planning" | "upcoming" | "ongoing" | "completed";

export type CurrencyCode =
  | "PLN" | "EUR" | "USD" | "GBP" | "CZK" | "CHF" | "JPY" | "HUF" | "SEK"
  | "NOK" | "DKK" | "TRY" | "THB" | "AUD" | "CAD" | "RON" | "ISK";

export type ActivityCategory =
  | "sightseeing" | "food" | "transport" | "hotel" | "activity" | "shopping" | "other";

export type ExpenseCategory =
  | "transport" | "accommodation" | "food" | "attractions" | "shopping" | "insurance" | "other";

export type PackingCategory =
  | "documents" | "clothes" | "electronics" | "toiletries" | "health" | "gear" | "other";

export type NoteType = "flight" | "hotel" | "ticket" | "contact" | "note";

export interface ItineraryItem {
  id: string;
  day: number;
  time: string; // HH:MM
  title: string;
  location: string;
  lat?: number;
  lng?: number;
  category: ActivityCategory;
  estimatedCost: number; // w walucie podróży
  notes: string;
  done: boolean;
  /** Ile minut trwa pobyt (brak = domyślnie wg kategorii). */
  duration?: number;
  /** Stała godzina (rezerwacja, bilet na godzinę) — automatyczne układanie jej nie przesuwa. */
  fixedTime?: boolean;
  /** Godziny otwarcia w formacie OpenStreetMap (np. „Mo-Fr 09:00-18:00; Sa 10:00-14:00”). */
  openingHours?: string;
}

export interface Expense {
  id: string;
  title: string;
  amount: number;
  currency: CurrencyCode;
  category: ExpenseCategory;
  date: string; // RRRR-MM-DD
  paid: boolean;
  notes?: string;
}

export interface PackingItem {
  id: string;
  name: string;
  quantity: number;
  category: PackingCategory;
  packed: boolean;
  essential?: boolean;
}

export interface NoteItem {
  id: string;
  title: string;
  type: NoteType;
  content: string;
  referenceCode?: string;
  link?: string;
}

export type BotActionType = "add_itinerary" | "add_packing" | "add_expenses" | "set_budget" | "add_notes";

export interface BotAction {
  id: string;
  label: string;
  type: BotActionType;
  payload: unknown;
  applied?: boolean;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  actions?: BotAction[];
}

/** Wpis w dzienniku podróży (wspomnienie): tekst, ocena i zdjęcia. */
export interface DiaryEntry {
  id: string;
  date: string; // RRRR-MM-DD
  title: string;
  text: string;
  /** Ocena 1–5. */
  rating: number;
  /** Nazwy plików zdjęć zapisanych na serwerze (adres: /api/photos/<nazwa>). */
  photos: string[];
  /** Kto dodał wpis (imię z konta). */
  author?: string;
  createdAt: string;
}

export interface Trip {
  id: string;
  title: string;
  destination: string;
  country: string;
  coverGradient: string;
  emoji: string;
  startDate: string;
  endDate: string;
  travelers: number;
  tripType: TripType;
  weather: WeatherType;
  status: TripStatus;
  currency: CurrencyCode;
  budgetLimit: number;
  centerLat: number;
  centerLng: number;
  /** true = środek mapy potwierdzony (preset lub wyszukiwarka). */
  locationVerified?: boolean;
  /** false = nie przestawiaj planu dnia automatycznie po zmianach (domyślnie włączone). */
  autoArrange?: boolean;
  /** Nocleg: z niego zaczyna się i kończy każdy dzień (trasy liczone od hotelu). */
  base?: { name: string; lat: number; lng: number };
  itinerary: ItineraryItem[];
  expenses: Expense[];
  packing: PackingItem[];
  notes: NoteItem[];
  chatHistory: ChatMessage[];
  diary: DiaryEntry[];
  createdAt: string;
}

/** Konto użytkownika (bez danych logowania). */
export interface User {
  id: string;
  name: string;
  email: string;
}

/** Dostęp do podróży: kto jest właścicielem, kto współpracuje, link z zaproszeniem. */
export interface TripMeta {
  role: "owner" | "member";
  owner: { id: string; name: string };
  members: { id: string; name: string }[];
  /** Kod zaproszenia (tylko dla właściciela; null = brak aktywnego linku). */
  invite: string | null;
  /** Numer wersji w bazie: chroni przed nadpisaniem cudzych zmian. */
  rev: number;
}

export type AIProvider = "offline" | "gemini" | "openai";

export interface AISettings {
  provider: AIProvider;
  apiKey: string;
  model: string;
  /** true = klucz w localStorage; false = tylko na czas sesji karty. */
  rememberKey: boolean;
  /** Opcjonalny klucz Google Places API (oceny ★ i liczba opinii). Przechowywany jak apiKey. */
  placesKey: string;
}
