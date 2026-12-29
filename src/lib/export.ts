/**
 * Eksport planu: plik kalendarza (.ics, RFC 5545) i trasa dnia w Mapach Google.
 */
import { ITEM_KINDS } from "@/lib/catalog";
import { addDays, timeToMin } from "@/lib/util";
import type { Day, PlanItem, Trip } from "@/types/trip";

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");

/** Zawijanie linii do 75 bajtów UTF-8 (wymóg formatu), bez rozcinania znaków. */
function fold(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
      size = 0;
    }
    cur += ch;
    size += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

const compact = (date: string) => date.replace(/-/g, "");
const stamp = () => new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/**
 * Wydarzenia w czasie „pływającym” (bez strefy): 10:00 w planie to 10:00 na miejscu,
 * niezależnie od strefy czasowej telefonu. Punkty bez godziny są wydarzeniami całodniowymi.
 */
export function planToIcs(trip: Trip): string {
  const now = stamp();
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//TripPilot//Plan podrozy//PL", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `X-WR-CALNAME:${esc(trip.title)}`];
  for (const day of trip.days) {
    for (const item of day.items) {
      const ev = ["BEGIN:VEVENT", `UID:${item.id}@trippilot`, `DTSTAMP:${now}`];
      const start = timeToMin(item.time);
      if (start === null) {
        ev.push(`DTSTART;VALUE=DATE:${compact(day.date)}`, `DTEND;VALUE=DATE:${compact(addDays(day.date, 1))}`);
      } else {
        const end = start + (item.duration || 60);
        const endDate = end >= 24 * 60 ? addDays(day.date, 1) : day.date;
        const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}${String(m % 60).padStart(2, "0")}00`;
        ev.push(`DTSTART:${compact(day.date)}T${hhmm(start)}`, `DTEND:${compact(endDate)}T${hhmm(end % (24 * 60))}`);
      }
      ev.push(`SUMMARY:${esc(`${ITEM_KINDS[item.kind].emoji} ${item.title}`)}`);
      if (item.place) {
        ev.push(`LOCATION:${esc([item.place.name, item.place.address].filter(Boolean).join(", "))}`);
        ev.push(`GEO:${item.place.lat.toFixed(6)};${item.place.lng.toFixed(6)}`);
      }
      const desc = [item.note, item.cost > 0 ? `Koszt: ${item.cost} ${trip.currency}` : "", day.title ? `Dzień: ${day.title}` : ""].filter(Boolean).join("\n");
      if (desc) ev.push(`DESCRIPTION:${esc(desc)}`);
      ev.push("END:VEVENT");
      lines.push(...ev);
    }
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

/**
 * Trasa dnia w Mapach Google (pieszo): start, cel i do 9 przystanków pośrednich
 * (więcej adres URL nie przyjmuje). Zwraca null, gdy dzień ma mniej niż 2 miejsca.
 */
export function dayRouteUrl(day: Day): string | null {
  const pts = day.items.filter((i): i is PlanItem & { place: NonNullable<PlanItem["place"]> } => !!i.place).map((i) => `${i.place.lat.toFixed(6)},${i.place.lng.toFixed(6)}`);
  if (pts.length < 2) return null;
  const used = pts.length > 11 ? [...pts.slice(0, 10), pts.at(-1)!] : pts;
  const params = new URLSearchParams({ api: "1", origin: used[0], destination: used.at(-1)!, travelmode: "walking" });
  if (used.length > 2) params.set("waypoints", used.slice(1, -1).join("|"));
  return `https://www.google.com/maps/dir/?${params}`;
}

/** Pobranie pliku wygenerowanego w przeglądarce. */
export function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Bezpieczna nazwa pliku z tytułu podróży. */
export function fileSlug(title: string): string {
  return (
    title
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/ł/g, "l")
      .replace(/Ł/g, "L")
      .replace(/[^\w]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .toLowerCase()
      .slice(0, 60) || "podroz"
  );
}
