/** Model danych TripPilot (wspólny dla serwera i przeglądarki). */

export interface User {
  id: string;
  name: string;
  email: string;
}

/** Miejsce sprawdzone na mapie (OpenStreetMap). */
export interface Place {
  name: string;
  address: string;
  lat: number;
  lng: number;
}

export type ItemKind = "sight" | "food" | "drink" | "activity" | "transport" | "other";

export interface PlanItem {
  id: string;
  /** "HH:MM" albo "" (bez godziny). */
  time: string;
  /** Czas trwania w minutach (0 = nie podano). */
  duration: number;
  title: string;
  kind: ItemKind;
  place: Place | null;
  note: string;
  /** Koszt dla całej grupy w walucie podróży. */
  cost: number;
  /** AI podało to miejsce, ale nie znaleziono go na mapie: warto sprawdzić. */
  unverified?: boolean;
}

export interface Day {
  date: string;
  title: string;
  items: PlanItem[];
}

export type Pace = "relaxed" | "normal" | "intense";

export type ExpenseCategory = "transport" | "stay" | "food" | "tickets" | "shopping" | "other";

export interface Expense {
  id: string;
  title: string;
  amount: number;
  currency: string;
  category: ExpenseCategory;
  date: string;
  paidBy: string;
}

export type PackingCategory = "documents" | "clothes" | "toiletries" | "electronics" | "health" | "gear" | "other";

export interface PackingItem {
  id: string;
  name: string;
  qty: number;
  category: PackingCategory;
  packed: boolean;
}

export interface Trip {
  id: string;
  title: string;
  destination: string;
  country: string;
  countryCode: string;
  lat: number | null;
  lng: number | null;
  startDate: string;
  endDate: string;
  travelers: number;
  currency: string;
  pace: Pace;
  interests: string[];
  /** 1 = oszczędnie, 2 = średnio, 3 = komfortowo. */
  budgetLevel: 1 | 2 | 3;
  /** Planowany budżet całej podróży w walucie podróży (0 = bez limitu). */
  budget: number;
  notes: string;
  days: Day[];
  expenses: Expense[];
  packing: PackingItem[];
  createdAt: string;
  updatedAt: string;
}

export interface TripMeta {
  role: "owner" | "member";
  owner: { id: string; name: string };
  members: { id: string; name: string }[];
  invite: string | null;
  rev: number;
}

export interface DiaryEntry {
  id: string;
  date: string;
  title: string;
  text: string;
  place: Place | null;
  /** 0 = bez nastroju, 1–5. */
  mood: number;
  tripId: string | null;
  photos: string[];
  createdAt: string;
  updatedAt: string;
}

/** Dane zdjęcia z EXIF (jeśli aparat je zapisał). */
export interface PhotoMeta {
  /** "RRRR-MM-DDTHH:MM:SS" w czasie lokalnym aparatu. */
  takenAt: string | null;
  lat: number | null;
  lng: number | null;
}

export interface DayForecast {
  date: string;
  code: number;
  tMax: number;
  tMin: number;
  rain: number | null;
}
