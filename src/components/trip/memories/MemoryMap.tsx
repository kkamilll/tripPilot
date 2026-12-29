"use client";

/**
 * Mapa wspomnień: miniatury zdjęć w miejscach, gdzie zostały zrobione (GPS z EXIF)
 * albo w miejscu wpisu, połączone trasą w kolejności przeżywania.
 */
import type * as Leaflet from "leaflet";
import { MapPinOff } from "lucide-react";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { photoUrl } from "@/components/diary/photos";
import { memoryPlaces, type TripMemories } from "@/components/trip/memories/data";
import { Card, Empty } from "@/components/ui";
import { dayColor } from "@/lib/catalog";
import { formatDay, plural } from "@/lib/util";
import { PHOTO_NAME } from "@/lib/validate";
import type { Trip } from "@/types/trip";

export function MemoryMap({ trip, mem, onPhoto }: { trip: Trip; mem: TripMemories; onPhoto: (photos: string[], i: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<{ L: typeof Leaflet; map: Leaflet.Map; layer: Leaflet.LayerGroup } | null>(null);
  const [ready, setReady] = useState(false);
  const places = useMemo(() => memoryPlaces(mem), [mem]);
  const open = useRef(onPhoto);
  open.current = onPhoto;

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
    const line: [number, number][] = [];
    for (const p of places) {
      const ll: [number, number] = [p.lat, p.lng];
      line.push(ll);
      const color = dayColor(p.dayIndex);
      const cover = p.photos[0];
      // Nazwy zdjęć to losowy hex (sprawdzony wzorcem), więc można je bezpiecznie wstawić do HTML.
      const html =
        cover && PHOTO_NAME.test(cover)
          ? `<div class="tp-photo-pin" style="border-color:${color}"><img src="${photoUrl(cover)}" alt="" loading="lazy">${p.photos.length > 1 ? `<span>${p.photos.length}</span>` : ""}</div>`
          : `<div class="tp-pin" style="background:${color}"><span>✎</span></div>`;
      const icon = L.divIcon({ className: "", html, iconSize: cover ? [52, 52] : [28, 28], iconAnchor: cover ? [26, 26] : [14, 28], popupAnchor: [0, cover ? -26 : -26] });

      const pop = document.createElement("div");
      pop.className = "tp-mem-pop";
      for (const e of p.entries.slice(0, 3)) {
        const t = document.createElement("strong");
        t.textContent = e.title || e.place?.name || "Wspomnienie";
        const d = document.createElement("div");
        d.className = "tp-pop-sub";
        const idx = mem.dayOf(e);
        d.textContent = `${idx >= 0 ? `Dzień ${idx + 1} · ` : ""}${formatDay(e.date)}`;
        pop.append(t, d);
      }
      if (p.photos.length) {
        const grid = document.createElement("div");
        grid.className = "tp-mem-grid";
        p.photos.slice(0, 6).forEach((name, i) => {
          const b = document.createElement("button");
          b.type = "button";
          b.setAttribute("aria-label", `Zdjęcie ${i + 1}`);
          const img = document.createElement("img");
          img.src = photoUrl(name);
          img.alt = "";
          img.loading = "lazy";
          b.append(img);
          b.addEventListener("click", () => open.current(p.photos, i));
          grid.append(b);
        });
        pop.append(grid);
      }
      L.marker(ll, { icon, title: p.entries[0]?.title || "" }).bindPopup(pop, { minWidth: 200, maxWidth: 260 }).addTo(layer);
    }
    if (line.length > 1) L.polyline(line, { color: "#0e6b63", weight: 3, opacity: 0.6, dashArray: "4 8" }).addTo(layer);
    if (line.length > 1) m.fitBounds(line, { padding: [50, 50], maxZoom: 16 });
    else if (line.length === 1) m.setView(line[0], 15);
    else if (trip.lat !== null && trip.lng !== null) m.setView([trip.lat, trip.lng], 12);
    else m.setView([50, 15], 4);
  }, [ready, places, mem, trip.lat, trip.lng]);

  const located = places.reduce((s, p) => s + p.photos.length, 0);

  return (
    <div className="space-y-3">
      <Card className="overflow-hidden">
        <div ref={box} className="h-[62vh] min-h-[360px] w-full" />
      </Card>
      {places.length ? (
        <p className="text-xs text-muted">
          Na mapie: {plural(places.length, ["miejsce", "miejsca", "miejsc"])}, {located} z {plural(mem.photos.length, ["zdjęcia", "zdjęć", "zdjęć"])}. Zdjęcia bez GPS pokazujemy w miejscu wpisu, jeśli je podasz.
        </p>
      ) : (
        <Empty icon={<MapPinOff className="size-5" />} title="Brak miejsc na mapie">
          Zdjęcia z telefonu z włączoną lokalizacją pojawią się tu same. Do pozostałych wpisów dodaj miejsce w edycji wpisu.
        </Empty>
      )}
    </div>
  );
}
