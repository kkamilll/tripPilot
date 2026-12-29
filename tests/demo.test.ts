import { beforeEach, expect, it } from "vitest";
import { handle, resetDemo } from "@/demo/backend";
import { KRAKOW, seed } from "@/demo/data";
import { trip } from "@/lib/validate";

const call = (method: string, url: string, body?: unknown) => handle(method, new URL(url, "http://localhost"), body);

beforeEach(resetDemo);

it("dane demo przechodzą tę samą walidację co prawdziwe", () => {
  for (const { trip: t } of seed().trips) expect(trip(JSON.parse(JSON.stringify(t)))).toEqual(t);
});

it("demo zapisuje zmiany i odrzuca niepoprawne dane jak serwer", () => {
  const { trip: t } = seed().trips[0];
  expect(call("PUT", `/api/trips/${KRAKOW}`, { trip: { ...t, title: "Nowy tytuł" } }).data).toMatchObject({ rev: 2 });
  expect(call("GET", `/api/trips/${KRAKOW}`).data).toMatchObject({ trip: { title: "Nowy tytuł" } });
  expect(call("PUT", `/api/trips/${KRAKOW}`, { trip: {} }).status).toBe(422);
  expect(call("GET", "/api/trips/nie-ma").status).toBe(404);
});

it("przykładowy plan powstaje dla wskazanych dni", () => {
  const dates = seed().trips[0].trip.days.map((d) => d.date).slice(1);
  const { days } = call("POST", `/api/trips/${KRAKOW}/plan`, { dates }).data as { days: { date: string; items: unknown[] }[] };
  expect(days.map((d) => d.date)).toEqual(dates);
  expect(days.every((d) => d.items.length > 0)).toBe(true);
});
