"use client";

/** Mapa planu: pinezki z numerami w kolorach dni, linia trasy każdego dnia, filtr dni. */
import type * as Leaflet from "leaflet";
import { Download, Loader2, MapPinOff } from "lucide-react";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { planPosterInput } from "@/components/trip/memories/data";
import { Button, Card, Empty, Segmented } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { DAY_COLORS, ITEM_KINDS } from "@/lib/catalog";
import { download, fileSlug } from "@/lib/export";
import { renderPoster } from "@/lib/media/poster";
import { pageFonts } from "@/lib/media/slideshow";
import { formatDay } from "@/lib/util";
import type { Trip } from "@/types/trip";


/** Element z tekstem (bez innerHTML: nazwy miejsc pochodzą od AI i użytkowników). */
function el(tag: string, text: string, className?: string): HTMLElement {
  const e = document.createElement(tag);
  e.textContent = text;
  if (className) e.className = className;
  return e;
}

export function MapTab({ trip, focusDay }: { trip: Trip; focusDay: string | null }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<{ L: typeof Leaflet; map: Leaflet.Map; layer: Leaflet.LayerGroup } | null>(null);
  const [ready, setReady] = useState(false);
  const [day, setDay] = useState<string>(focusDay ?? "all");
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  /** Plakat z trasą całego planu (PNG 1600×2000) do pobrania. */
  async function savePoster() {
    setSaving(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 1600;
      canvas.height = 2000;
      const failed = await renderPoster(canvas, planPosterInput(trip), await pageFonts());
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
      if (!blob) throw new Error("Nie udało się zapisać obrazu");
      download(blob, `${fileSlug(trip.title)}-mapa.png`);
      if (failed) toast("Część mapy się nie wczytała: sprawdź połączenie i spróbuj ponownie");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Nie udało się zapisać mapy");
    } finally {
      setSaving(false);
    }
  }

  const points = useMemo(
    () =>
      trip.days.flatMap((d, di) =>
        d.items.filter((i) => i.place).map((i, k) => ({ item: i, place: i.place!, date: d.date, dayIndex: di, n: k + 1 }))
      ),
    [trip.days]
  );

  useEffect(() => {
    let cancelled = false;
    void import("leaflet").then((mod) => {
      const L = (mod as unknown as { default?: typeof Leaflet }).default ?? (mod as unknown as typeof Leaflet);
      if (cancelled || !box.current || map.current) return;
      const m = L.map(box.current, { zoomControl: true, scrollWheelZoom: true });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
      }).addTo(m);
      map.current = { L, map: m, layer: L.layerGroup().addTo(m) };
      setReady(true);
    });
    return () => {
      cancelled = true;
      map.current?.map.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const ctx = map.current;
    if (!ready || !ctx) return;
    const { L, map: m, layer } = ctx;
    layer.clearLayers();
    const shown = points.filter((p) => day === "all" || p.date === day);
    const bounds: [number, number][] = [];
    const byDay = new Map<number, [number, number][]>();
    for (const p of shown) {
      const color = DAY_COLORS[p.dayIndex % DAY_COLORS.length];
      const ll: [number, number] = [p.place.lat, p.place.lng];
      bounds.push(ll);
      (byDay.get(p.dayIndex) ?? byDay.set(p.dayIndex, []).get(p.dayIndex)!).push(ll);
      const icon = L.divIcon({
        className: "",
        html: `<div class="tp-pin" style="background:${color}"><span>${p.n}</span></div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 28],
        popupAnchor: [0, -26],
      });
      const pop = document.createElement("div");
      pop.append(
        el("strong", `${ITEM_KINDS[p.item.kind].emoji} ${p.item.title}`),
        el("div", `Dzień ${p.dayIndex + 1}${p.item.time ? `, ${p.item.time}` : ""}`, "tp-pop-sub"),
        el("div", [p.place.name, p.place.address].filter(Boolean).join(" · "), "tp-pop-sub")
      );
      L.marker(ll, { icon, title: p.item.title }).bindPopup(pop).addTo(layer);
    }
    for (const [di, line] of byDay) {
      if (line.length > 1) L.polyline(line, { color: DAY_COLORS[di % DAY_COLORS.length], weight: 3, opacity: 0.7, dashArray: "6 6" }).addTo(layer);
    }
    if (bounds.length > 1) m.fitBounds(bounds, { padding: [40, 40], maxZoom: 16 });
    else if (bounds.length === 1) m.setView(bounds[0], 15);
    else if (trip.lat !== null && trip.lng !== null) m.setView([trip.lat, trip.lng], 12);
    else m.setView([50, 15], 4);
  }, [ready, points, day, trip.lat, trip.lng]);

  const daysWithPoints = trip.days.map((d, i) => ({ d, i })).filter(({ d }) => d.items.some((x) => x.place));

  return (
    <div className="space-y-3">
      {daysWithPoints.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segmented
            className="min-w-0 flex-1"
            value={day}
            onChange={setDay}
            options={[{ value: "all", label: "Wszystkie dni" }, ...daysWithPoints.map(({ d, i }) => ({ value: d.date, label: `${i + 1}. ${formatDay(d.date)}` }))]}
          />
          <Button size="sm" disabled={saving} icon={saving ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />} onClick={() => void savePoster()}>
            Zapisz jako obraz
          </Button>
        </div>
      )}
      <Card className="overflow-hidden">
        <div ref={box} className="h-[65vh] min-h-[360px] w-full" />
      </Card>
      {!points.length && (
        <Empty icon={<MapPinOff className="size-5" />} title="Brak miejsc na mapie">
          Punkty planu z wybranym miejscem pojawią się tutaj. Ułóż plan z AI albo dodaj miejsca ręcznie.
        </Empty>
      )}
    </div>
  );
}
