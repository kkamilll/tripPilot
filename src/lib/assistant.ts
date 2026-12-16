/**
 * Asystent podróży.
 * Tryb offline działa zawsze: rozpoznaje intencję i przygotowuje gotowe akcje (przyciski).
 * Z kluczem AI: plan dnia układa model (z weryfikacją miejsc na mapie), a na inne pytania
 * odpowiada model — przyciski akcji nadal pochodzą z trybu offline.
 */
import { aiEnabled, chat, describeError, providerName } from "@/lib/api/llm";
import { describeSpot, findSpots, type Spot, type SpotKind } from "@/lib/api/overpass";
import { countryCodeAt } from "@/lib/api/wikivoyage";
import { findAttractions, isTrending } from "@/lib/api/wikipedia";
import { findViral, liveGuide, socialSearches, VIRAL_KINDS, type LiveTopic } from "@/lib/discover";
import { findCityTransit } from "@/lib/guide/cities";
import { countryCodeByName, countryInfo, UNIVERSAL_APPS } from "@/lib/guide/countries";
import { ACTIVITY_CATEGORIES, TRIP_TYPES, WEATHER_TYPES } from "@/lib/catalog";
import { formatMoney, totalSpent } from "@/lib/money";
import { aiPlanAll } from "@/lib/planner/aiPlan";
import { estimateAsExpenses, estimateBudget } from "@/lib/planner/budget";
import { missingPacking } from "@/lib/planner/packing";
import { emptyDays, fitIntoSchedule, pickDays } from "@/lib/planner/schedule";
import { arrangeDays } from "@/lib/planner/smartDay";
import { costFromEur, costFromLevel } from "@/lib/pricing";
import { avgDistanceToPlan, findStays, nightCost, nights, planCenter, rankStays, STAY_KINDS, stayLinks } from "@/lib/stays";
import { planDays, suggestItinerary } from "@/lib/planner/suggestions";
import { findPreset } from "@/lib/presets";
import { distanceKm, isAbroad, plural, points, sortByTime, tripDays, uid } from "@/lib/util";
import { actionPayload } from "@/lib/validate";
import type { AISettings, BotAction, BotActionType, ItineraryItem, NoteItem, Trip } from "@/types/trip";

export interface Reply {
  content: string;
  actions?: BotAction[];
  provider: AISettings["provider"];
}

export const QUICK_PROMPTS = [
  { label: "Ułóż plan", prompt: "Wygeneruj plan dnia" },
  { label: "🔥 Viralowe miejsca", prompt: "Co jest teraz viralowe i najlepiej oceniane?" },
  { label: "🚇 Komunikacja", prompt: "Jak poruszać się po mieście? Jakie aplikacje i bilety?" },
  { label: "⚠️ Na co uważać", prompt: "Na co uważać? Oszustwa, zasady i mandaty" },
  { label: "🛏️ Gdzie spać?", prompt: "Gdzie najlepiej spać? Poleć hotele i okolice" },
  { label: "Policz budżet", prompt: "Policz budżet" },
  { label: "Co spakować?", prompt: "Co spakować?" },
  { label: "Gdzie zjeść?", prompt: "Gdzie zjeść i wyjść wieczorem?" },
  { label: "Czego brakuje?", prompt: "Sprawdź, czego brakuje" },
];

// ---------- Intencje ----------

type Intent =
  | { kind: "audit" }
  | { kind: "plan"; day?: number }
  | { kind: "budget" }
  | { kind: "packing" }
  | { kind: "food" }
  | { kind: "viral" }
  | { kind: "transport" }
  | { kind: "safety" }
  | { kind: "stay" }
  | { kind: "tips" }
  | { kind: "help" };

const has = (q: string, words: string[]) => words.some((w) => q.includes(w));

export function detectIntent(input: string, days: number): Intent {
  const q = input.toLowerCase();
  if (has(q, ["brakuje", "audyt", "status", "podsumuj"]) || /^sprawd[źz],? czego/.test(q)) return { kind: "audit" };
  if (has(q, ["nocleg", "hotel", "hostel", "spać", "spac ", "gdzie spac", "przenocow", "zakwater", "airbnb", "booking", "apartament", "pensjonat", "kwater"])) return { kind: "stay" };
  if (has(q, ["viral", "tiktok", "instagram", "na topie", "modne", "trend", "najlepiej ocenian", "najlepsze", "najpopularniejsz", "hit", "perełk", "perelk", "must see", "kultow"])) return { kind: "viral" };
  if (has(q, ["komunikac", "transport", "metro", "autobus", "tramwaj", "bilet", "aplikacj", "lotnisk", "taxi", "taksów", "taksow", "uber", "bolt", "dojazd", "dojecha", "porusza", "przejazd"])) return { kind: "transport" };
  if (has(q, ["uważać", "uwazac", "bezpiecz", "oszust", "kieszonk", "zasady", "mandat", "napiw", "przepis", "niebezpiecz", "scam", "naciąga", "naciaga", "numer alarm"])) return { kind: "safety" };
  if (has(q, ["plan", "harmonogram", "zwiedz", "atrakcj", "co rob", "co zobacz", "dzień", "dzien"])) {
    const m = q.match(/dzie[ńn]\s*(\d+)/);
    return { kind: "plan", day: m ? Math.min(days, Math.max(1, parseInt(m[1], 10))) : undefined };
  }
  if (has(q, ["budżet", "budzet", "pieni", "koszt", "ile wyd", "wydat", "oszczędz", "kasa"])) return { kind: "budget" };
  if (has(q, ["pakow", "spakow", "walizk", "plecak", "zabra", "checklis"])) return { kind: "packing" };
  if (has(q, ["zjeść", "zjesc", "restaurac", "knajp", "kawiar", "kawa", "jedzen", "kuchni", "kolacj", "obiad", "śniadan", "sniadan", "pub", "wyjść wieczorem", "wyjsc wieczorem", "drink", "piwo"]) || /\bbar(y|ów|ze)?\b/.test(q)) return { kind: "food" };
  if (has(q, ["tip", "porad", "pogod"])) return { kind: "tips" };
  return { kind: "help" };
}

const act = (label: string, type: BotActionType, payload: unknown): BotAction => ({ id: uid("act"), label, type, payload });

// ---------- Odpowiedzi offline ----------

async function audit(trip: Trip): Promise<Reply> {
  const days = tripDays(trip);
  const empty = emptyDays(trip.itinerary, days);
  const spent = totalSpent(trip);
  const lines = [
    empty.length
      ? `• **Plan:** dni bez punktów: ${empty.join(", ")}.`
      : `• **Plan:** wszystkie ${days} dni mają punkty (${points(trip.itinerary.length)}).`,
    trip.budgetLimit > 0
      ? `• **Budżet:** ${formatMoney(spent, trip.currency)} z ${formatMoney(trip.budgetLimit, trip.currency)} (${Math.round((spent / trip.budgetLimit) * 100)}%).`
      : "• **Budżet:** limit nie jest ustawiony.",
    trip.packing.length
      ? `• **Pakowanie:** spakowano ${trip.packing.filter((p) => p.packed).length} z ${trip.packing.length}.`
      : "• **Pakowanie:** lista jest pusta.",
    ...(trip.notes.length ? [] : ["• **Rezerwacje:** brak numerów lotów, noclegu i kontaktów."]),
  ];

  const actions: BotAction[] = [];
  if (empty.length) {
    const sug = (await suggestItinerary(trip, empty[0])).items;
    if (sug.length) actions.push(act(`Uzupełnij dzień ${empty[0]} (${points(sug.length)})`, "add_itinerary", sug));
  }
  const missing = missingPacking(trip);
  if (trip.packing.length < 8 && missing.length) actions.push(act(`Dodaj listę pakowania (${missing.length})`, "add_packing", missing));
  if (trip.budgetLimit <= 0) {
    const est = estimateBudget(trip);
    actions.push(act(`Ustaw budżet ${formatMoney(est.total, trip.currency)}`, "set_budget", est.total));
  }

  return {
    content: `Przegląd podróży **${trip.title}**:\n\n${lines.join("\n")}${actions.length ? "\n\nMogę od razu uzupełnić braki:" : ""}`,
    actions,
    provider: "offline",
  };
}

async function plan(trip: Trip, day?: number): Promise<Reply> {
  const { items, source, wikiStatus, venues } = await suggestItinerary(trip, day);
  if (!items.length) {
    return {
      content: `Nie mam już nowych propozycji dla **${trip.destination}**${day ? ` (dzień ${day})` : ""}: wszystko jest w planie albo dni są pełne.\n\nDodaj własny punkt w zakładce **Plan**. Wyszukiwarka znajdzie dowolne miejsce.`,
      provider: "offline",
    };
  }
  const list = items
    .map((s) => `• **Dzień ${s.day}, ${s.time}**: ${s.title}${s.estimatedCost > 0 ? ` · ~${formatMoney(s.estimatedCost, trip.currency)}` : ""}`)
    .join("\n");
  const footer: Record<string, string> = {
    preset: "Wszystkie miejsca mają pinezki na mapie.",
    wiki: venues
      ? "Dni są ułożone wokół jednej okolicy: znane atrakcje z Wikipedii i OpenStreetMap oraz prawdziwe restauracje i bary w pobliżu, wszystko z pinezkami. Przy każdym lokalu jest link do opinii w Mapach Google. Sprawdź je przed wyjściem, bo mapa nie ma ocen."
      : "Dni są ułożone wokół jednej okolicy: znane atrakcje z pinezkami, a przy posiłkach link do restauracji w pobliżu (nie udało się pobrać lokali z OpenStreetMap).",
    exhausted: "Znane atrakcje w okolicy masz już w planie, więc to ogólny szkic bez pinezek.",
    none: "Nie znalazłem atrakcji w Wikipedii (albo nie ma internetu), więc to ogólny szkic bez pinezek.",
    unverified: "To ogólny szkic. Ustaw dokładną lokalizację w zakładce **Mapa**, a zaproponuję prawdziwe miejsca z pinezkami.",
  };
  const moved = day && items.some((s) => s.day !== day) ? `\n\nDzień ${day} był prawie pełny, więc część punktów trafiła na inne dni.` : "";
  return {
    content: `Propozycja dla **${trip.destination}** (${day ? `dzień ${day}` : `${tripDays(trip)} dni`}):\n\n${list}\n\n${footer[source === "template" ? wikiStatus ?? "none" : source]}${moved}`,
    actions: [act(`Dodaj ${points(items.length)} do planu`, "add_itinerary", items)],
    provider: "offline",
  };
}

function budget(trip: Trip): Reply {
  const est = estimateBudget(trip);
  const m = (n: number) => formatMoney(n, trip.currency);
  return {
    content: `Szacunek dla **${trip.destination}** (${est.days} dni, ${trip.travelers} os.):\n\n• **Razem:** ${m(est.total)} (~${m(est.perPerson)} na osobę, ${m(est.perDay)} dziennie)\n${est.parts
      .map((p) => `• ${p.label}: ~${m(p.amount)}`)
      .join("\n")}\n• Zapas: ~${m(est.buffer)}\n\nObecnie wpisane wydatki: **${m(totalSpent(trip))}**.`,
    actions: [
      act(`Ustaw limit ${m(est.total)}`, "set_budget", est.total),
      act("Dodaj szacunek jako planowane wydatki", "add_expenses", estimateAsExpenses(trip, est)),
    ],
    provider: "offline",
  };
}

function packing(trip: Trip): Reply {
  const missing = missingPacking(trip);
  return {
    content: `Lista pod **${trip.destination}** (${tripDays(trip)} dni, ${WEATHER_TYPES[trip.weather].label.toLowerCase()}, ${TRIP_TYPES[trip.tripType].label.toLowerCase()}${isAbroad(trip) ? ", za granicą" : ""}).\n\n${
      missing.length
        ? `Brakuje **${missing.length}** pozycji, m.in.:\n${missing.slice(0, 6).map((p) => `• ${p.name} ×${p.quantity}`).join("\n")}`
        : "Wszystko z podstawowej listy już masz."
    }`,
    actions: missing.length ? [act(`Dodaj ${missing.length} rzeczy do pakowania`, "add_packing", missing)] : undefined,
    provider: "offline",
  };
}

const FOOD_GROUPS: { kinds: SpotKind[]; title: string; n: number }[] = [
  { kinds: ["restaurant"], title: "🍽️ Restauracje", n: 6 },
  { kinds: ["street"], title: "🌯 Street food", n: 3 },
  { kinds: ["cafe", "sweet"], title: "☕ Kawiarnie i słodkości", n: 4 },
  { kinds: ["bar"], title: "🍸 Bary i puby", n: 4 },
];

/** Prawdziwe lokale z OpenStreetMap blisko centrum podróży (za darmo, bez AI). */
async function food(trip: Trip): Promise<Reply> {
  if (!trip.locationVerified) {
    return { content: "Najpierw ustaw lokalizację podróży w zakładce **Mapa**. Wtedy znajdę prawdziwe restauracje, kawiarnie i bary w okolicy.", provider: "offline" };
  }
  let spots: Spot[];
  try {
    spots = await findSpots(trip.centerLat, trip.centerLng, 2000);
  } catch {
    return { content: "Nie udało się pobrać lokali z OpenStreetMap (brak internetu albo serwer jest zajęty). Spróbuj za chwilę.", provider: "offline" };
  }
  // Środek miasta bywa daleko od planu — preferuj lokale blisko zaplanowanych punktów.
  const pins = trip.itinerary.filter((i) => i.lat !== undefined).map((i) => ({ lat: i.lat!, lng: i.lng! }));
  const bonus = (s: Spot) => (pins.some((p) => distanceKm(p, s) < 0.6) ? 2 : 0);
  const groups = FOOD_GROUPS.map((g) => ({
    ...g,
    list: spots.filter((s) => g.kinds.includes(s.kind)).sort((a, b) => b.score + bonus(b) - (a.score + bonus(a))).slice(0, g.n),
  })).filter((g) => g.list.length);
  if (!groups.length) return { content: `Nie znalazłem lokali w OpenStreetMap w okolicy ${trip.destination}.`, provider: "offline" };

  const line = (s: Spot) => `• **${s.name}**${s.cuisine ? ` (${s.cuisine})` : ""}`;
  const notes: NoteItem[] = groups.flatMap((g) =>
    g.list.map((s) => ({ id: uid("note"), title: `${g.title.split(" ")[0]} ${s.name}`, type: "note" as const, content: describeSpot(s) }))
  );
  return {
    content: `Lokale w okolicy **${trip.destination}** z OpenStreetMap. Najwyżej są te najlepiej opisane na mapie (zwykle znane miejsca, bez sieciówek):\n\n${groups
      .map((g) => `**${g.title}**\n${g.list.map(line).join("\n")}`)
      .join("\n\n")}\n\nMapa nie ma ocen: przy każdym lokalu zapiszę link do opinii w Mapach Google. Konkretne lokale trafiają też do planu, gdy napiszesz „Zaplanuj dzień N”.`,
    actions: [act(`Zapisz ${notes.length} lokali w notatkach`, "add_notes", notes)],
    provider: "offline",
  };
}

function tips(trip: Trip): Reply {
  const list = findPreset(trip.destination)?.tips ?? [
    `Pobierz mapy offline okolicy ${trip.destination} przed wyjazdem.`,
    "Zrób zdjęcia dokumentów i biletów i trzymaj je w chmurze.",
    `Płacąc kartą, wybieraj walutę lokalną (${trip.currency}), nie przeliczenie terminala (DCC).`,
    "Najpopularniejsze atrakcje i noclegi rezerwuj z wyprzedzeniem, z darmowym odwołaniem.",
  ];
  const notes: NoteItem[] = list.map((t, i) => ({ id: uid("note"), title: `Porada ${i + 1}: ${trip.destination}`, type: "note", content: t }));
  return {
    content: `Praktyczne porady dla **${trip.destination}**:\n\n${list.map((t) => `• ${t}`).join("\n")}`,
    actions: [act("Zapisz porady w notatkach", "add_notes", notes)],
    provider: "offline",
  };
}

// ---------- Viral, komunikacja, bezpieczeństwo ----------

async function viral(trip: Trip, s?: AISettings): Promise<Reply> {
  if (!trip.locationVerified) {
    return { content: "Najpierw ustaw lokalizację podróży w zakładce **Mapa**. Wtedy znajdę popularne i viralowe miejsca.", provider: "offline" };
  }
  if (s && aiEnabled(s)) {
    const r = await findViral(trip, s, "all");
    const items: ItineraryItem[] = r.places
      .filter((p) => p.lat !== undefined)
      .map((p) => ({
        id: uid("it"), day: 1, time: p.kind === "bar" ? "21:00" : VIRAL_KINDS[p.kind].category === "food" ? "13:00" : "10:00",
        title: p.name, location: p.area ?? trip.destination, lat: p.lat, lng: p.lng, category: VIRAL_KINDS[p.kind].category,
        estimatedCost: p.priceEur !== undefined ? costFromEur(trip, p.priceEur) : costFromLevel(trip, p.price, p.kind === "bar" ? "drink" : ["cafe", "sweet", "street"].includes(p.kind) ? "snack" : "food"), notes: [p.why, p.mustTry ? `Co zamówić/zobaczyć: ${p.mustTry}.` : "", p.tip ? `Rada: ${p.tip}` : ""].filter(Boolean).join(" "), done: false,
      }));
    const spread = items.map((it, i) => ({ ...it, day: (i % tripDays(trip)) + 1 }));
    const fitted = fitIntoSchedule(trip.itinerary, spread, tripDays(trip));
    const list = r.places
      .map((p) => `• ${VIRAL_KINDS[p.kind].emoji} **${p.name}**${p.rating ? ` ★ ${p.rating}${p.reviews ? ` (${p.reviews.toLocaleString("pl-PL")})` : ""}` : ""}${p.area ? ` · ${p.area}` : ""}: ${p.why}${p.mustTry ? ` *Spróbuj: ${p.mustTry}.*` : ""}`)
      .join("\n");
    return {
      content: `${r.summary ? `${r.summary}\n\n` : ""}**Na topie w ${trip.destination}** (wyszukane w sieci przez ${providerName(s)}):\n\n${list}\n\nWięcej szczegółów, źródła i dodawanie pojedynczych miejsc: zakładka **Odkrywaj**.`,
      actions: fitted.length ? [act(`Dodaj ${points(fitted.length)} do planu`, "add_itinerary", fitted)] : undefined,
      provider: s.provider,
    };
  }
  const [attrs, spots] = await Promise.all([
    findAttractions(trip.centerLat, trip.centerLng).catch(() => []),
    findSpots(trip.centerLat, trip.centerLng, 2500).catch(() => [] as Spot[]),
  ]);
  const top = attrs.slice(0, 6);
  const hot = attrs.filter(isTrending).slice(0, 3);
  const famous = spots.filter((x) => x.famous && x.kind !== "attraction" && x.kind !== "viewpoint").slice(0, 5);
  const links = socialSearches(trip.destination, "food").slice(0, 3).map((l) => `${l.label}: ${l.url}`).join("\n");
  return {
    content: [
      top.length ? `**Najpopularniejsze atrakcje** (wg wyświetleń z ostatnich 30 dni):\n${top.map((a, i) => `• ${i + 1}. ${a.title}${a.views ? ` · ${a.views.toLocaleString("pl-PL")} wyśw.` : ""}${isTrending(a) ? " 🔥" : ""}`).join("\n")}` : "",
      hot.length ? `**🔥 Rośnie zainteresowanie w tym tygodniu:** ${hot.map((a) => a.title).join(", ")}.` : "",
      famous.length ? `**Kultowe lokale** (z własnym wpisem w Wikipedii):\n${famous.map((f) => `• ${f.name}${f.cuisine ? ` (${f.cuisine})` : ""}`).join("\n")}` : "",
      `**Co jest viralowe teraz?** Sprawdź najnowsze filmiki:\n${links}`,
      "*Z darmowym kluczem Gemini przeszukam TikToka, Instagrama, opinie Google i Reddita i podam konkretne viralowe miejsca z ocenami.*",
    ].filter(Boolean).join("\n\n"),
    actions: top.length
      ? [act(`Dodaj ${points(Math.min(4, top.length))} najpopularniejsze do planu`, "add_itinerary", fitIntoSchedule(trip.itinerary, top.slice(0, 4).map((a, i) => ({ id: uid("it"), day: (i % tripDays(trip)) + 1, time: ["10:00", "15:00"][i % 2], title: a.title, location: a.title, lat: a.lat, lng: a.lng, category: a.category, estimatedCost: 0, notes: a.notes, done: false })), tripDays(trip)))]
      : undefined,
    provider: "offline",
  };
}

async function tripCountry(trip: Trip) {
  const code = (trip.locationVerified ? await countryCodeAt(trip.centerLat, trip.centerLng).catch(() => undefined) : undefined) ?? countryCodeByName(trip.country);
  return countryInfo(code);
}

async function transport(trip: Trip): Promise<Reply> {
  const city = findCityTransit(trip.destination, trip.locationVerified ? { lat: trip.centerLat, lng: trip.centerLng } : undefined);
  const country = await tripCountry(trip);
  const apps = [...(city?.apps ?? []), ...(country?.transitApps ?? []), ...(country?.rideApps ?? [])];
  const parts = [
    city ? `**Komunikacja: ${city.name}** · ${city.operator}` : `**Komunikacja: ${trip.destination}**`,
    apps.length ? `**Aplikacje:**\n${apps.map((a) => `• ${a.name}: ${a.what}`).join("\n")}` : "",
    city ? `**Bilety:**\n${city.tickets.map((t) => `• ${t}`).join("\n")}` : "",
    city?.airport ? `**Z lotniska:** ${city.airport}` : "",
    city?.watchOut.length ? `**Uważaj:**\n${city.watchOut.map((t) => `• ${t}`).join("\n")}` : "",
    `**Zawsze przydatne:** ${UNIVERSAL_APPS.slice(0, 3).map((a) => a.name).join(", ")}.`,
    "Linie metra i tramwajów, stacje na mapie i przewodnik Wikivoyage znajdziesz w zakładce **Przewodnik**.",
  ].filter(Boolean);
  const notes: NoteItem[] = [{ id: uid("note"), title: `Komunikacja: ${trip.destination}`, type: "note", content: parts.slice(0, -2).join("\n\n").replace(/\*\*/g, "") }];
  return { content: parts.join("\n\n"), actions: [act("Zapisz w notatkach", "add_notes", notes)], provider: "offline" };
}

async function safety(trip: Trip): Promise<Reply> {
  const city = findCityTransit(trip.destination, trip.locationVerified ? { lat: trip.centerLat, lng: trip.centerLng } : undefined);
  const country = await tripCountry(trip);
  if (!country && !city) return tips(trip);
  const parts = [
    country ? `**Numer alarmowy:** ${country.emergency}` : "",
    [...(city?.watchOut ?? []), ...(country?.scams ?? [])].length ? `**Typowe pułapki:**\n${[...(city?.watchOut ?? []), ...(country?.scams ?? [])].map((t) => `• ${t}`).join("\n")}` : "",
    country?.rules.length ? `**Zasady i mandaty:**\n${country.rules.map((t) => `• ${t}`).join("\n")}` : "",
    country ? `**Napiwki:** ${country.tipping}` : "",
    country ? `**Pieniądze:** ${country.money}` : "",
    country ? `**Gniazdka:** ${country.plugs}${country.adapter ? " — weź przejściówkę." : "."} **Woda z kranu:** ${country.tapWater}.` : "",
    "Aktualne ostrzeżenia MSZ: https://www.gov.pl/web/dyplomacja/informacje-dla-podrozujacych",
  ].filter(Boolean);
  const notes: NoteItem[] = [{ id: uid("note"), title: `Na co uważać: ${trip.destination}`, type: "note", content: parts.join("\n\n").replace(/\*\*/g, "") }];
  return { content: `Na co uważać w **${trip.destination}**:\n\n${parts.join("\n\n")}`, actions: [act("Zapisz w notatkach", "add_notes", notes)], provider: "offline" };
}

async function stay(trip: Trip): Promise<Reply> {
  const links = stayLinks(trip);
  const linkText = links.map((l) => `• ${l.label}: ${l.url}`).join("\n");
  const c = planCenter(trip);
  const n = nights(trip);
  let list = "";
  if (trip.locationVerified) {
    const found = await findStays(trip.centerLat, trip.centerLng, 3000).catch(() => []);
    const top = rankStays(trip, found).slice(0, 7);
    list = top
      .map((s) => {
        const avg = avgDistanceToPlan(trip, s);
        return `• **${s.name}** ${STAY_KINDS[s.kind].emoji}${s.stars ? ` ${"★".repeat(s.stars)}` : ""} · ~${formatMoney(nightCost(trip, s), trip.currency)}/noc${avg !== undefined ? ` · śr. ${avg < 1 ? `${Math.round(avg * 1000)} m` : `${avg.toFixed(1)} km`} do miejsc z planu` : ""}${s.address ? ` · ${s.address}` : ""}`;
      })
      .join("\n");
  }
  const parts = [
    `**Noclegi: ${trip.destination}** · ${plural(n, ["noc", "noce", "nocy"])}, ${trip.travelers} os.`,
    c.fromPlan ? "Najlepiej spać blisko miejsc z Twojego planu — wtedy każdy dzień zaczyna się bez długiego dojazdu. Ranking poniżej to uwzględnia." : "Wskazówka: dodaj miejsca do planu, a polecę noclegi najbliżej nich.",
    trip.base ? `**Twój nocleg:** ${trip.base.name} (trasy dni liczone od niego).` : "",
    list ? `**Polecane w okolicy** (cena to szacunek):\n${list}` : "",
    `**Szukaj na swoje daty:**\n${linkText}`,
    "W zakładce **Odkrywaj → Noclegi** kliknij **„Mój nocleg”**, a plan każdego dnia zacznie się i skończy w hotelu.",
  ].filter(Boolean);
  const notes: NoteItem[] = [{ id: uid("note"), title: `Noclegi: ${trip.destination}`, type: "note", content: parts.join("\n\n").replace(/\*\*/g, "") }];
  return { content: parts.join("\n\n"), actions: [act("Zapisz w notatkach", "add_notes", notes)], provider: "offline" };
}

/** Z kluczem AI: odpowiedź z aktualnym wyszukiwaniem w sieci + baza offline jako akcje. */
async function liveReply(trip: Trip, s: AISettings, topic: LiveTopic): Promise<Reply> {
  const fb = topic === "transport" ? await transport(trip) : topic === "stay" ? await stay(trip) : await safety(trip);
  const g = await liveGuide(trip, s, topic);
  const src = g.sources.slice(0, 5).map((x) => `• ${x.title}: ${x.url}`).join("\n");
  const notes: NoteItem[] = [{ id: uid("note"), title: `${topic === "transport" ? "Komunikacja" : topic === "stay" ? "Gdzie spać" : "Na co uważać"} (z sieci): ${trip.destination}`, type: "note", content: g.text.replace(/\*\*/g, "").slice(0, 4000) }];
  return { content: `${g.text}${src ? `\n\n**Źródła:**\n${src}` : ""}`, actions: [act("Zapisz w notatkach", "add_notes", notes), ...(fb.actions ?? []).map((a) => ({ ...a, label: `${a.label} (baza TripPilot)` }))], provider: s.provider };
}

function help(trip: Trip): Reply {
  return {
    content: `Pomogę zaplanować **${trip.title}**. Napisz na przykład:\n\n• **„Zaplanuj dzień 2”**: konkretne miejsca z pinezkami\n• **„Policz budżet”**: szacunek na ${trip.travelers} os.\n• **„Co spakować?”**: lista pod pogodę i styl wyjazdu\n• **„Gdzie zjeść?”**: prawdziwe restauracje, kawiarnie i bary w okolicy\n• **„Co jest viralowe?”**: najpopularniejsze i najlepiej oceniane miejsca\n• **„Jak się poruszać?”**: komunikacja, aplikacje, bilety, dojazd z lotniska\n• **„Na co uważać?”**: oszustwa, zasady, mandaty, napiwki\n• **„Gdzie spać?”**: noclegi blisko Twojego planu z cenami i linkami\n• **„Sprawdź, czego brakuje”**: przegląd całej podróży`,
    provider: "offline",
  };
}

async function offline(trip: Trip, input: string): Promise<Reply> {
  const intent = detectIntent(input, tripDays(trip));
  switch (intent.kind) {
    case "audit": return audit(trip);
    case "plan": return plan(trip, intent.day);
    case "budget": return budget(trip);
    case "packing": return packing(trip);
    case "food": return food(trip);
    case "viral": return viral(trip);
    case "transport": return transport(trip);
    case "safety": return safety(trip);
    case "stay": return stay(trip);
    case "tips": return tips(trip);
    default: return help(trip);
  }
}

// ---------- AI ----------

async function aiPlanReply(trip: Trip, s: AISettings, day?: number): Promise<Reply> {
  const days = tripDays(trip);
  const result = await aiPlanAll(trip, s, planDays(trip, days, day), days);
  const items = fitIntoSchedule(trip.itinerary, result.items, days);
  if (!items.length) {
    return { content: `${providerName(s)} zaproponował tylko miejsca, które już są w planie (albo dni są pełne). Spróbuj „Zaplanuj dzień N” dla innego dnia.`, provider: s.provider };
  }
  const byDay = new Map<number, ItineraryItem[]>();
  items.forEach((i) => byDay.set(i.day, [...(byDay.get(i.day) ?? []), i]));
  const body = [...byDay.entries()]
    .sort(([a], [b]) => a - b)
    .map(([d, list]) =>
      `**Dzień ${d}${result.areas[d] ? `: ${result.areas[d]}` : ""}**\n${sortByTime(list)
        .map((i) => `• **${i.time}** ${ACTIVITY_CATEGORIES[i.category].emoji} ${i.title}${i.estimatedCost > 0 ? ` · ~${formatMoney(i.estimatedCost, trip.currency)}` : ""}${i.lat === undefined ? " ⚠️" : ""}`)
        .join("\n")}`
    )
    .join("\n\n");
  const total = result.verified + result.unverified;
  const pins = result.unverified
    ? `📍 ${result.verified} z ${total} miejsc znalazłem na mapie. Miejsca z ⚠️ sprawdź przed wizytą.`
    : `📍 Wszystkie ${total} miejsca mają pinezki.`;
  const left = emptyDays([...trip.itinerary, ...items], days);
  const more = !day && left.length ? `\n\nPuste dni: ${left.join(", ")}. Napisz „Zaplanuj dzień ${left[0]}”.` : "";
  return {
    content: `Plan od ${providerName(s)} dla **${trip.destination}**:\n\n${body}\n\n${pins}${more}`,
    actions: [act(`Dodaj ${points(items.length)} do planu`, "add_itinerary", items)],
    provider: s.provider,
  };
}

function systemPrompt(trip: Trip): string {
  const days = tripDays(trip);
  return `Jesteś konkretnym polskim asystentem podróży w aplikacji TripPilot.
Podróż: ${trip.title} — ${trip.destination}, ${trip.country}
Daty: ${trip.startDate || "brak"} – ${trip.endDate || "brak"} (${days} dni), ${trip.travelers} os.
Styl: ${TRIP_TYPES[trip.tripType].label}, pogoda: ${WEATHER_TYPES[trip.weather].label}
Budżet: limit ${trip.budgetLimit} ${trip.currency}, wpisane wydatki ${Math.round(totalSpent(trip))} ${trip.currency}
Plan: ${trip.itinerary.map((i) => `D${i.day} ${i.time} ${i.title}`).join("; ") || "pusty"}
Pakowanie: ${trip.packing.filter((p) => p.packed).length}/${trip.packing.length}
Odpowiadaj po polsku, zwięźle, w punktach. Podawaj realne ceny i praktyczne wskazówki.`;
}

export async function ask(trip: Trip, input: string, s: AISettings): Promise<Reply> {
  input = input.slice(0, 2000);
  if (!aiEnabled(s)) return offline(trip, input);

  const name = providerName(s);
  const intent = detectIntent(input, tripDays(trip));
  if (intent.kind === "plan") {
    try {
      return await aiPlanReply(trip, s, intent.day);
    } catch (err) {
      const fb = await offline(trip, input);
      return { ...fb, content: `*(${name}: ${describeError(err)}. Plan ułożyłem offline.)*\n\n${fb.content}` };
    }
  }

  if (intent.kind === "viral" || intent.kind === "transport" || intent.kind === "safety" || intent.kind === "stay") {
    try {
      return intent.kind === "viral" ? await viral(trip, s) : await liveReply(trip, s, intent.kind);
    } catch (err) {
      const fb = await offline(trip, input);
      return { ...fb, content: `*(${name}: ${describeError(err)}. Odpowiadam z bazy offline.)*\n\n${fb.content}` };
    }
  }

  const turns = [...trip.chatHistory.slice(-6).map((m) => ({ role: m.role, content: m.content })), { role: "user" as const, content: input }];
  const [fb, ai] = await Promise.allSettled([offline(trip, input), chat(s, systemPrompt(trip), turns)]);
  const actions = fb.status === "fulfilled" && intent.kind !== "help" ? fb.value.actions : undefined;
  if (ai.status === "fulfilled") return { content: ai.value, actions, provider: s.provider };
  return {
    content: `*(${name}: ${describeError(ai.reason)}. Odpowiadam w trybie offline.)*\n\n${fb.status === "fulfilled" ? fb.value.content : "Spróbuj ponownie za chwilę."}`,
    actions,
    provider: "offline",
  };
}

// ---------- Akcje ----------

/** Stosuje akcję asystenta do podróży. Zwraca nową podróż i komunikat. */
export function applyAction(trip: Trip, action: BotAction): { trip: Trip; message: string } {
  const p = actionPayload(action, trip);
  switch (p.type) {
    case "add_itinerary": {
      const items = fitIntoSchedule(trip.itinerary, p.items, tripDays(trip));
      const next = arrangeDays({ ...trip, itinerary: [...trip.itinerary, ...items] }, new Set(items.map((i) => i.day)));
      return { trip: next, message: items.length ? `Dodano ${points(items.length)} do planu` : "Nic nowego do dodania" };
    }
    case "add_packing": {
      const have = new Set(trip.packing.map((x) => x.name.toLowerCase()));
      const items = p.items.filter((x) => !have.has(x.name.toLowerCase()));
      return { trip: { ...trip, packing: [...trip.packing, ...items] }, message: `Dodano ${items.length} rzeczy do pakowania` };
    }
    case "add_expenses":
      return { trip: { ...trip, expenses: [...trip.expenses, ...p.items] }, message: `Dodano ${plural(p.items.length, ["wydatek", "wydatki", "wydatków"])} do budżetu` };
    case "add_notes":
      return { trip: { ...trip, notes: [...trip.notes, ...p.items] }, message: "Zapisano w notatkach" };
    case "set_budget":
      return { trip: { ...trip, budgetLimit: p.value }, message: `Limit budżetu: ${formatMoney(p.value, trip.currency)}` };
  }
}
