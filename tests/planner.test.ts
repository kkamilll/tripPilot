import { afterEach, expect, it, vi } from "vitest";
import { setGeminiKey } from "@/server/gemini";
import { planDays } from "@/server/planner";
import { trip } from "@/lib/validate";

afterEach(() => vi.unstubAllGlobals());

const item = (over: Record<string, unknown>) => ({ time: "09:00", durationMin: 60, title: "x", kind: "sight", placeName: "", address: "", costPerPersonEur: 0, note: "", ...over });

it("plan od AI: miejsca z mapy dostają pinezkę, nieznalezione oznaczenie, a koszt walutę podróży", async () => {
  setGeminiKey("klucz-testowy-12345678901");
  const answer = {
    days: [{
      date: "2026-05-01",
      title: "Start",
      items: [
        item({ time: "12:00", title: "Zamek", placeName: "Wawel", costPerPersonEur: 10 }),
        item({ time: "8:30", title: "Kawa", kind: "wymyślony", placeName: "Nie istnieje" }),
        item({ title: "" }),
      ],
    }],
  };
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL) => {
    const url = new URL(input);
    if (url.hostname === "generativelanguage.googleapis.com") return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] });
    if (url.hostname === "api.nbp.pl") return Response.json([{ effectiveDate: "2026-04-30", rates: [{ code: "EUR", mid: 4 }] }]);
    if (url.hostname === "nominatim.openstreetmap.org") return Response.json(url.searchParams.get("q") === "Wawel" ? [{ lat: "50.054", lon: "19.935", name: "Wawel" }] : []);
    throw new Error(`Nieoczekiwane zapytanie: ${url.hostname}`);
  }));
  const t = trip({ id: "t", destination: "Kraków", lat: 50.06, lng: 19.94, startDate: "2026-05-01", endDate: "2026-05-01", travelers: 2, currency: "PLN" })!;
  const [day] = await planDays(t, ["2026-05-01"], "");
  expect(day.items.map((i) => [i.time, i.title, i.kind, i.cost, i.place?.lat ?? null, !!i.unverified])).toEqual([
    ["08:30", "Kawa", "other", 0, null, true],
    ["12:00", "Zamek", "sight", 80, 50.054, false],
  ]);
});
