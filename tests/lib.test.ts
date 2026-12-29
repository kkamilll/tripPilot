import { describe, expect, it } from "vitest";
import { planToIcs, dayRouteUrl, fileSlug } from "@/lib/export";
import { parseExif } from "@/lib/media/exif";
import { GifEncoder } from "@/lib/media/gif";
import { convert } from "@/lib/money";
import { guessClimate, packingList } from "@/lib/packing";
import { formatRange, plural, tripDates } from "@/lib/util";
import { diaryInput, isDate, syncDays, trip } from "@/lib/validate";

const base = { id: "trip_1", destination: "Lizbona", startDate: "2026-05-01", endDate: "2026-05-03", currency: "EUR" };
const place = { name: "Belém", address: "Lizbona", lat: 38.69, lng: -9.21 };
const make = (over: Record<string, unknown> = {}) => trip({ ...base, ...over })!;

describe("walidacja", () => {
  it("odrzuca nieistniejące daty", () => {
    expect(isDate("2028-02-29")).toBe(true);
    for (const d of ["2026-02-31", "2026-13-01", "2026-5-1", "", null]) expect(isDate(d)).toBe(false);
  });

  it("czyści niezaufane dane podróży", () => {
    const t = make({ travelers: 9999, currency: "XXX", interests: ["muzea", "<script>"], notes: "a\u202Eb\u0000", days: "nie-lista", expenses: [{ title: "Bilet", amount: -5 }, null] });
    expect(t).toMatchObject({ travelers: 50, currency: "PLN", interests: ["muzea"], notes: "ab", expenses: [] });
    expect(t.days.map((d) => d.date)).toEqual(["2026-05-01", "2026-05-02", "2026-05-03"]);
    expect(trip({ ...base, destination: "" })).toBeNull();
    expect(trip([])).toBeNull();
  });

  it("zmiana dat zachowuje plan z tych samych dni", () => {
    const days = make({ days: [{ date: "2026-05-02", items: [{ title: "Muzeum" }] }] }).days;
    const moved = syncDays(days, "2026-05-02", "2026-05-04");
    expect(moved.map((d) => d.items.length)).toEqual([1, 0, 0]);
  });

  it("wpis pamiętnika przyjmuje tylko nazwy zdjęć z serwera", () => {
    expect(diaryInput({ title: "a", photos: ["../../etc/passwd", `${"a".repeat(32)}.jpg`] })!.photos).toEqual([`${"a".repeat(32)}.jpg`]);
    expect(diaryInput({ title: " " })).toBeNull();
  });
});

describe("daty, tekst i pieniądze", () => {
  it("liczy dni przez zmianę czasu i ogranicza długość podróży", () => {
    expect(tripDates("2026-03-28", "2026-03-30")).toEqual(["2026-03-28", "2026-03-29", "2026-03-30"]);
    expect(tripDates("2026-01-01", "2026-12-31")).toHaveLength(30);
  });

  it("odmienia i formatuje po polsku", () => {
    const f: [string, string, string] = ["zdjęcie", "zdjęcia", "zdjęć"];
    expect([1, 3, 5, 12, 22].map((n) => plural(n, f))).toEqual(["1 zdjęcie", "3 zdjęcia", "5 zdjęć", "12 zdjęć", "22 zdjęcia"]);
    expect(formatRange("2026-12-28", "2027-01-03")).toBe("28 gru 2026 - 3 sty 2027");
    expect(fileSlug("Łódź i Kraków!")).toBe("lodz-i-krakow");
  });

  it("przelicza waluty przez złotówki", () => {
    expect(convert(10, "EUR", "PLN", { EUR: 4, PLN: 1 })).toBe(40);
    expect(convert(40, "PLN", "EUR", { EUR: 4, PLN: 1 })).toBe(10);
  });
});

describe("eksport", () => {
  it("tworzy poprawny kalendarz i nie pozwala wstrzyknąć linii", () => {
    const ics = planToIcs(make({ days: [{ date: "2026-05-01", items: [{ title: "Kolacja, wino\rATTACH:zle", time: "23:30", duration: 60, place }, { title: "Bez godziny" }] }] }));
    expect(ics).toContain("DTSTART:20260501T233000\r\nDTEND:20260502T003000");
    expect(ics).toContain("DTSTART;VALUE=DATE:20260501");
    expect(ics).toContain("Kolacja\\, wino\\nATTACH:zle");
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });

  it("trasa dnia mieści się w limicie Map Google", () => {
    const days = make({ days: [{ date: "2026-05-01", items: Array.from({ length: 20 }, (_, i) => ({ title: `P${i}`, place })) }] }).days;
    expect(new URL(dayRouteUrl(days[0])!).searchParams.get("waypoints")!.split("|")).toHaveLength(9);
    expect(dayRouteUrl(days[1])).toBeNull();
  });
});

describe("pakowanie", () => {
  it("dopasowuje listę do pogody i miejsca", () => {
    const names = (t: ReturnType<typeof make>, c: Parameters<typeof packingList>[1]) => packingList(t, c).map((p) => p.name);
    expect(names(make({ countryCode: "pt" }), "warm")).toEqual(expect.arrayContaining(["Krem z filtrem", "Paszport lub dowód osobisty"]));
    expect(names(make({ countryCode: "pl" }), "cold")).toContain("Dowód osobisty");
    expect(guessClimate(make({ lat: 50, lng: 20, startDate: "2026-01-10", endDate: "2026-01-11" }), [])).toBe("cold");
  });
});

describe("zdjęcia", () => {
  it("czyta datę z EXIF i nie wywraca się na śmieciach", () => {
    const date = "2026:05:01 10:20:30\0";
    const tiff = new Uint8Array(26 + date.length);
    const v = new DataView(tiff.buffer);
    v.setUint16(0, 0x4949);
    v.setUint16(2, 42, true);
    v.setUint32(4, 8, true);
    v.setUint16(8, 1, true);
    v.setUint16(10, 0x0132, true);
    v.setUint16(12, 2, true);
    v.setUint32(14, date.length, true);
    v.setUint32(18, 26, true);
    tiff.set(new TextEncoder().encode(date), 26);
    const len = tiff.length + 8;
    const jpg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, len >> 8, len & 255, 0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff]);
    expect(parseExif(jpg.buffer)).toEqual({ takenAt: "2026-05-01T10:20:30", lat: null, lng: null });
    for (let cut = 0; cut < jpg.length; cut++) expect(() => parseExif(jpg.slice(0, cut).buffer)).not.toThrow();
  });

  it("składa poprawny plik GIF", () => {
    const gif = new GifEncoder(4, 4);
    gif.addFrame(new Uint8Array(64).fill(200), { delayMs: 100 });
    const bytes = Buffer.concat(gif.finish());
    expect(bytes.subarray(0, 6).toString()).toBe("GIF89a");
    expect(bytes.at(-1)).toBe(0x3b);
  });
});
