"use client";

import type * as Leaflet from "leaflet";
import { Crosshair, Layers, Loader2, LocateFixed, MapPin, MousePointerClick, X } from "lucide-react";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AddToPlan, LinkChips, type MapFocus } from "@/components/PlaceBits";
import { PlaceSearch } from "@/components/PlaceSearch";
import { Button, Card, cx, Field, IconButton, Segmented } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import type { TripUpdater } from "@/hooks/useTrips";
import { reverseGeocode, type Place } from "@/lib/api/geocode";
import { describeSpot, findSpots, findUtilities, SPOT_KINDS, UTILITY_KINDS, type Spot, type UtilityKind } from "@/lib/api/overpass";
import { findStations, type Station } from "@/lib/api/transit";
import { findAttractions, isTrending, type Attraction } from "@/lib/api/wikipedia";
import { ACTIVITY_CATEGORIES, dayColor } from "@/lib/catalog";
import { addToPlan, placeLinks, type PlanCandidate, type SocialLink } from "@/lib/discover";
import { costFromSpotKind, perPersonLabel } from "@/lib/pricing";
import { sortByTime, tripDays, uid } from "@/lib/util";
import { escapeHtml } from "@/lib/validate";
import type { ActivityCategory, Trip } from "@/types/trip";

type L = typeof Leaflet;
type Overlay = "plan" | "sights" | "food" | "transit" | "useful";
type Base = "standard" | "transit";

const OVERLAYS: { id: Overlay; label: string }[] = [
  { id: "plan", label: "📍 Plan" },
  { id: "sights", label: "📸 Atrakcje" },
  { id: "food", label: "🍽️ Jedzenie" },
  { id: "transit", label: "🚇 Stacje" },
  { id: "useful", label: "💊 Przydatne" },
];

const USEFUL_DEFAULT: UtilityKind[] = ["pharmacy", "atm", "toilets", "info"];
const STATION_ICON: Record<Station["kind"], string> = { subway: "🚇", train: "🚆", tram: "🚋", ferry: "⛴️" };

/** Punkt wybrany na mapie (POI z warstwy) — szczegóły w panelu React, nie w HTML popupu. */
interface Selected {
  key: string;
  title: string;
  subtitle: string;
  lat: number;
  lng: number;
  details?: string;
  links: SocialLink[];
  candidate?: PlanCandidate;
}

/** Siatka ~2 km: przesunięcie mapy o kawałek nie generuje nowego zapytania (lepszy cache). */
function snapBbox(b: Leaflet.LatLngBounds): [number, number, number, number] {
  const g = 0.02;
  return [Math.floor(b.getSouth() / g) * g, Math.floor(b.getWest() / g) * g, Math.ceil(b.getNorth() / g) * g, Math.ceil(b.getEast() / g) * g];
}

function dot(emoji: string, color: string, size = 26, extra = "") {
  return `<div class="tp-poi${extra}" style="--c:${color};width:${size}px;height:${size}px;font-size:${Math.round(size * 0.55)}px">${emoji}</div>`;
}

export function MapTab({ trip, update, focus }: { trip: Trip; update: TripUpdater; focus?: MapFocus | null }) {
  const toast = useToast();
  const box = useRef<HTMLDivElement>(null);
  const lib = useRef<L | null>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const tiles = useRef<Leaflet.TileLayer | null>(null);
  const layers = useRef<Partial<Record<Overlay | "me" | "focus", Leaflet.LayerGroup>>>({});
  const [ready, setReady] = useState(false);
  const [filter, setFilter] = useState<number | "all">("all");
  const [pin, setPin] = useState<{ lat: number; lng: number; label: string | null; loading: boolean } | null>(null);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [active, setActive] = useState<Set<Overlay>>(new Set(["plan"]));
  const [base, setBase] = useState<Base>("standard");
  const [useful, setUseful] = useState<UtilityKind[]>(USEFUL_DEFAULT);
  const [view, setView] = useState<{ bbox: [number, number, number, number]; zoom: number } | null>(null);
  const [status, setStatus] = useState<Partial<Record<Overlay, "loading" | "error" | "zoom" | number>>>({});
  const [data, setData] = useState<{ sights?: Attraction[]; food?: Spot[]; stations?: Station[]; useful?: Awaited<ReturnType<typeof findUtilities>> }>({});
  const days = tripDays(trip);

  // Inicjalizacja mapy (raz). Leaflet ładowany dynamicznie — działa tylko w przeglądarce.
  useEffect(() => {
    let cancelled = false;
    import("leaflet").then((mod) => {
      if (cancelled || !box.current || map.current) return;
      const L = (mod.default ?? mod) as L;
      lib.current = L;
      const m = L.map(box.current, { zoomControl: true, attributionControl: true }).setView([trip.centerLat, trip.centerLng], trip.locationVerified ? 13 : 5);
      for (const k of ["useful", "transit", "food", "sights", "plan", "me", "focus"] as const) layers.current[k] = L.layerGroup().addTo(m);
      m.on("click", (e: Leaflet.LeafletMouseEvent) => {
        const { lat, lng } = e.latlng;
        setSelected(null);
        setPin({ lat, lng, label: null, loading: true });
        reverseGeocode(lat, lng)
          .then((p) => setPin((cur) => (cur && cur.lat === lat ? { ...cur, label: p?.name ?? null, loading: false } : cur)))
          .catch(() => setPin((cur) => (cur && cur.lat === lat ? { ...cur, loading: false } : cur)));
      });
      const onMove = () => setView({ bbox: snapBbox(m.getBounds()), zoom: m.getZoom() });
      m.on("moveend", onMove);
      onMove();
      map.current = m;
      setReady(true);
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Podkład: zwykła mapa albo mapa komunikacji (linie metra, tramwajów, autobusów).
  useEffect(() => {
    const L = lib.current;
    const m = map.current;
    if (!ready || !L || !m) return;
    tiles.current?.remove();
    const osm = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
    tiles.current = (base === "transit"
      ? L.tileLayer("https://tileserver.memomaps.de/tilegen/{z}/{x}/{y}.png", { maxZoom: 18, attribution: `Mapa komunikacji: <a href="https://memomaps.de" target="_blank" rel="noopener">memomaps.de</a> CC-BY-SA, dane ${osm}` })
      : L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: osm })
    ).addTo(m);
    tiles.current.bringToBack();
  }, [ready, base]);

  // Dane warstw: atrakcje i jedzenie wokół środka (raz), stacje i przydatne — dla widoku mapy.
  useEffect(() => {
    if (!trip.locationVerified) return;
    if (active.has("sights") && !data.sights) {
      setStatus((s) => ({ ...s, sights: "loading" }));
      findAttractions(trip.centerLat, trip.centerLng).then(
        (r) => (setData((d) => ({ ...d, sights: r })), setStatus((s) => ({ ...s, sights: r.length }))),
        () => setStatus((s) => ({ ...s, sights: "error" }))
      );
    }
    if (active.has("food") && !data.food) {
      setStatus((s) => ({ ...s, food: "loading" }));
      findSpots(trip.centerLat, trip.centerLng, 2500).then(
        (r) => (setData((d) => ({ ...d, food: r })), setStatus((s) => ({ ...s, food: r.length }))),
        () => setStatus((s) => ({ ...s, food: "error" }))
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, trip.locationVerified, trip.centerLat, trip.centerLng]);

  const bboxKey = view ? view.bbox.join(",") : "";
  useEffect(() => {
    if (!view) return;
    let alive = true;
    const big = view.zoom < 13;
    if (active.has("transit")) {
      if (big) setStatus((s) => ({ ...s, transit: "zoom" }));
      else {
        setStatus((s) => ({ ...s, transit: "loading" }));
        findStations(view.bbox).then(
          (r) => alive && (setData((d) => ({ ...d, stations: r })), setStatus((s) => ({ ...s, transit: r.length }))),
          () => alive && setStatus((s) => ({ ...s, transit: "error" }))
        );
      }
    }
    if (active.has("useful")) {
      if (view.zoom < 14) setStatus((s) => ({ ...s, useful: "zoom" }));
      else {
        setStatus((s) => ({ ...s, useful: "loading" }));
        findUtilities(view.bbox, useful).then(
          (r) => alive && (setData((d) => ({ ...d, useful: r })), setStatus((s) => ({ ...s, useful: r.length }))),
          () => alive && setStatus((s) => ({ ...s, useful: "error" }))
        );
      }
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bboxKey, view?.zoom, active, useful.join("|")]);

  // Plan: pinezki i trasy dni.
  const pinned = useMemo(() => sortByTime(trip.itinerary.filter((i) => i.lat !== undefined && i.lng !== undefined && (filter === "all" || i.day === filter))), [trip.itinerary, filter]);
  useEffect(() => {
    const L = lib.current;
    const g = layers.current.plan;
    if (!ready || !L || !g) return;
    g.clearLayers();
    if (!active.has("plan")) return;
    if (trip.locationVerified) {
      L.marker([trip.centerLat, trip.centerLng], { icon: L.divIcon({ className: "", html: '<div class="tp-center"></div>', iconSize: [16, 16], iconAnchor: [8, 8] }), keyboard: false, zIndexOffset: -100 })
        .bindTooltip(escapeHtml(trip.destination))
        .addTo(g);
    }
    if (trip.base) {
      L.marker([trip.base.lat, trip.base.lng], { icon: L.divIcon({ className: "", html: '<div class="tp-base">🛏️</div>', iconSize: [30, 30], iconAnchor: [15, 15] }), zIndexOffset: 1500, title: trip.base.name })
        .bindPopup(`<strong>🛏️ ${escapeHtml(trip.base.name)}</strong><br><span style="opacity:.7">Twój nocleg · tu zaczyna się każdy dzień</span>`)
        .addTo(g);
    }
    const byDay = new Map<number, [number, number][]>();
    pinned.forEach((i, idx) => {
      const ll: [number, number] = [i.lat!, i.lng!];
      byDay.set(i.day, [...(byDay.get(i.day) ?? []), ll]);
      const n = filter === "all" ? i.day : pinned.filter((x) => x.day === i.day).indexOf(i) + 1;
      const cat = ACTIVITY_CATEGORIES[i.category];
      L.marker(ll, {
        icon: L.divIcon({ className: "", html: `<div class="tp-pin${i.done ? " is-done" : ""}" style="background:${dayColor(i.day)}"><span>${n}</span></div>`, iconSize: [28, 28], iconAnchor: [14, 28], popupAnchor: [0, -26] }),
        title: i.title,
        zIndexOffset: 1000 + idx,
      })
        .bindPopup(`<strong>${escapeHtml(i.title)}</strong><br><span style="opacity:.7">Dzień ${i.day} · ${escapeHtml(i.time)} · ${cat.emoji} ${escapeHtml(cat.label)}</span>${i.location && i.location !== i.title ? `<br>${escapeHtml(i.location)}` : ""}`)
        .addTo(g);
    });
    byDay.forEach((pts, d) => {
      if (pts.length > 1) L.polyline(pts, { color: dayColor(d), weight: 3, opacity: 0.75, dashArray: "6 6" }).addTo(g);
    });
  }, [ready, pinned, filter, active, trip.centerLat, trip.centerLng, trip.locationVerified, trip.destination, trip.base]);

  // Dopasowanie widoku do planu przy zmianie filtra dni (nie przy każdym ruchu mapy).
  useEffect(() => {
    const m = map.current;
    if (!ready || !m || focus) return;
    const pts = pinned.map((i) => [i.lat!, i.lng!] as [number, number]);
    if (pts.length > 1) m.fitBounds(pts, { padding: [40, 40], maxZoom: 15 });
    else if (pts.length === 1) m.setView(pts[0], 15);
    else m.setView([trip.centerLat, trip.centerLng], trip.locationVerified ? 13 : 5);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, filter, trip.centerLat, trip.centerLng, trip.locationVerified]);

  // Warstwy POI.
  useEffect(() => {
    const L = lib.current;
    if (!ready || !L) return;
    const add = (g: Leaflet.LayerGroup | undefined, lat: number, lng: number, html: string, title: string, sel: Selected, size = 26) => {
      if (!g) return;
      L.marker([lat, lng], { icon: L.divIcon({ className: "", html, iconSize: [size, size], iconAnchor: [size / 2, size / 2] }), title, riseOnHover: true })
        .on("click", (e) => {
          L.DomEvent.stopPropagation(e);
          setPin(null);
          setSelected(sel);
        })
        .addTo(g);
    };

    const sights = layers.current.sights;
    sights?.clearLayers();
    if (active.has("sights")) {
      (data.sights ?? []).forEach((a, i) => {
        const hot = isTrending(a);
        add(sights, a.lat, a.lng, dot(hot ? "🔥" : a.category === "activity" ? "🌳" : "🏛️", "#2f7fb5", i < 10 ? 30 : 24, i < 10 ? " is-top" : ""), a.title, {
          key: a.title,
          title: a.title,
          subtitle: `#${i + 1} popularności${a.views ? ` · ${a.views.toLocaleString("pl-PL")} wyświetleń w 30 dni` : ""}${hot ? " · 🔥 rośnie zainteresowanie" : ""}`,
          details: a.description,
          lat: a.lat,
          lng: a.lng,
          links: [...(a.link ? [{ label: "Wikipedia", url: a.link }] : []), ...placeLinks(a.title, trip.destination, a).slice(0, 2)],
          candidate: { title: a.title, lat: a.lat, lng: a.lng, category: a.category, notes: a.notes, location: a.title },
        });
      });
    }

    const food = layers.current.food;
    food?.clearLayers();
    if (active.has("food")) {
      (data.food ?? []).filter((s) => s.kind !== "attraction" && s.kind !== "viewpoint").slice(0, 100).forEach((s) => {
        const k = SPOT_KINDS[s.kind];
        add(food, s.lat, s.lng, dot(k.emoji, k.color, s.famous ? 28 : 22, s.famous ? " is-top" : ""), s.name, {
          key: s.id,
          title: s.name,
          subtitle: [k.label, s.cuisine, perPersonLabel(trip, costFromSpotKind(trip, s.kind)), s.famous ? "⭐ kultowe" : ""].filter(Boolean).join(" · "),
          details: [s.address, s.openingHours ? `🕒 ${s.openingHours}` : ""].filter(Boolean).join(" · "),
          lat: s.lat,
          lng: s.lng,
          links: [...placeLinks(s.name, trip.destination, s), ...(s.website ? [{ label: "Strona", url: s.website }] : [])],
          candidate: { title: s.name, lat: s.lat, lng: s.lng, category: "food", notes: describeSpot(s), location: s.address, openingHours: s.openingHours, estimatedCost: costFromSpotKind(trip, s.kind), duration: s.kind === "cafe" || s.kind === "sweet" || s.kind === "street" ? 40 : undefined, time: s.kind === "bar" ? "21:00" : s.kind === "cafe" || s.kind === "sweet" ? "16:00" : undefined },
        });
      });
      (data.food ?? []).filter((s) => s.kind === "viewpoint").forEach((s) =>
        add(food, s.lat, s.lng, dot("🌅", SPOT_KINDS.viewpoint.color, 24), s.name, {
          key: s.id, title: s.name, subtitle: "Punkt widokowy", lat: s.lat, lng: s.lng, links: placeLinks(s.name, trip.destination, s),
          candidate: { title: s.name, lat: s.lat, lng: s.lng, category: "sightseeing", notes: describeSpot(s), time: "18:00" },
        })
      );
    }

    const transit = layers.current.transit;
    transit?.clearLayers();
    if (active.has("transit")) {
      (data.stations ?? []).forEach((s) =>
        add(transit, s.lat, s.lng, dot(STATION_ICON[s.kind], s.kind === "subway" ? "#c0392b" : s.kind === "tram" ? "#c49a1a" : "#5468d4", s.kind === "tram" ? 18 : 22), s.name, {
          key: s.id,
          title: s.name,
          subtitle: { subway: "Stacja metra", train: "Stacja kolejowa", tram: "Przystanek tramwajowy", ferry: "Przystań" }[s.kind],
          lat: s.lat,
          lng: s.lng,
          links: [{ label: "Odjazdy w Mapach Google", url: `https://www.google.com/maps/search/${encodeURIComponent(s.name)}/@${s.lat},${s.lng},17z` }],
        })
      );
    }

    const util = layers.current.useful;
    util?.clearLayers();
    if (active.has("useful")) {
      (data.useful ?? []).filter((u) => useful.includes(u.kind)).forEach((u) => {
        const k = UTILITY_KINDS[u.kind];
        add(util, u.lat, u.lng, dot(k.emoji, k.color, 20), u.name, {
          key: u.id, title: u.name, subtitle: [k.label, u.note].filter(Boolean).join(" · "), details: u.openingHours ? `🕒 ${u.openingHours}` : undefined, lat: u.lat, lng: u.lng,
          links: [{ label: "Prowadź", url: `https://www.google.com/maps/dir/?api=1&destination=${u.lat},${u.lng}` }],
        });
      });
    }
  }, [ready, active, data, useful, trip.destination, trip.travelers, trip.currency, trip.country]);

  // Pokazanie punktu z innej zakładki („Na mapie”).
  useEffect(() => {
    const L = lib.current;
    const m = map.current;
    const g = layers.current.focus;
    if (!ready || !L || !m || !g || !focus) return;
    g.clearLayers();
    L.marker([focus.lat, focus.lng], { icon: L.divIcon({ className: "", html: '<div class="tp-focus"></div>', iconSize: [22, 22], iconAnchor: [11, 11] }), zIndexOffset: 2000 })
      .bindTooltip(escapeHtml(focus.label), { permanent: true, direction: "top", offset: [0, -12] })
      .addTo(g);
    m.setView([focus.lat, focus.lng], 17);
  }, [ready, focus]);

  function toggle(o: Overlay) {
    setActive((prev) => {
      const next = new Set(prev);
      if (next.has(o)) next.delete(o);
      else next.add(o);
      return next;
    });
  }

  function locate() {
    if (!navigator.geolocation) return toast("Ta przeglądarka nie udostępnia lokalizacji");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const L = lib.current;
        const m = map.current;
        const g = layers.current.me;
        if (!L || !m || !g) return;
        g.clearLayers();
        const ll: [number, number] = [p.coords.latitude, p.coords.longitude];
        L.circle(ll, { radius: Math.min(p.coords.accuracy, 500), color: "#2f7fb5", weight: 1, fillOpacity: 0.12 }).addTo(g);
        L.marker(ll, { icon: L.divIcon({ className: "", html: '<div class="tp-me"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), zIndexOffset: 3000 }).bindTooltip("Tu jesteś").addTo(g);
        m.setView(ll, 16);
      },
      () => toast("Nie udało się ustalić lokalizacji (brak zgody lub sygnału)"),
      { enableHighAccuracy: true, timeout: 12_000 }
    );
  }

  function setLocation(p: Place) {
    update((t) => ({ ...t, centerLat: p.lat, centerLng: p.lng, locationVerified: true }));
    setData({});
    toast(`Lokalizacja podróży: ${p.name}`);
  }

  function goTo(p: Place) {
    map.current?.setView([p.lat, p.lng], 17);
    setSelected({
      key: `search:${p.lat},${p.lng}`,
      title: p.name,
      subtitle: p.label,
      lat: p.lat,
      lng: p.lng,
      links: placeLinks(p.name, trip.destination, p),
      candidate: { title: p.name, lat: p.lat, lng: p.lng, category: "sightseeing", notes: `Opinie i zdjęcia: ${placeLinks(p.name, trip.destination, p)[0].url}`, location: p.label.split(",").slice(0, 2).join(",") },
    });
  }

  const unpinned = trip.itinerary.filter((i) => i.lat === undefined).length;
  const pinnedCount = trip.itinerary.length - unpinned;
  const statusText = (o: Overlay) => {
    const s = status[o];
    if (!active.has(o) || o === "plan" || s === undefined) return null;
    if (s === "loading") return <Loader2 className="size-3 animate-spin" />;
    if (s === "error") return <span className="text-bad">błąd</span>;
    if (s === "zoom") return <span className="text-warn">przybliż</span>;
    return <span className="opacity-70">{s}</span>;
  };

  return (
    <div className="space-y-4">
      {!trip.locationVerified && (
        <Card className="border-warn/40 bg-warn/5 p-4">
          <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-warn"><Crosshair className="size-4" /> Ustaw, gdzie jest {trip.destination}</p>
          <p className="mb-3 text-xs text-ink-2">Dzięki temu mapa, pogoda, przewodnik i propozycje będą dotyczyć właściwego miejsca.</p>
          <PlaceSearch onPick={setLocation} initial={trip.destination} placeholder="Wyszukaj miasto lub region" />
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1 text-xs font-medium text-muted"><Layers className="size-3.5" /> Warstwy:</span>
        {OVERLAYS.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={active.has(o.id)}
            disabled={o.id !== "plan" && !trip.locationVerified}
            onClick={() => toggle(o.id)}
            className={cx("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors disabled:opacity-40", active.has(o.id) ? "border-transparent bg-ink text-panel" : "border-line bg-panel text-ink-2 hover:border-line-strong")}
          >
            {o.label} {statusText(o.id)}
          </button>
        ))}
        <span className="mx-1 h-4 w-px bg-line" />
        <Segmented<Base> value={base} onChange={setBase} options={[{ value: "standard", label: "Mapa" }, { value: "transit", label: "Linie komunikacji" }]} />
      </div>

      {active.has("useful") && (
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(UTILITY_KINDS) as UtilityKind[]).map((k) => (
            <button key={k} type="button" aria-pressed={useful.includes(k)} onClick={() => setUseful((u) => (u.includes(k) ? u.filter((x) => x !== k) : [...u, k]))} className={cx("rounded-full px-2.5 py-1 text-[11px] font-medium", useful.includes(k) ? "bg-brand-soft text-brand-ink" : "bg-chip text-muted")}>
              {UTILITY_KINDS[k].emoji} {UTILITY_KINDS[k].label}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        {active.has("plan") ? (
          <Segmented value={filter} onChange={setFilter} options={[{ value: "all" as const, label: "Wszystkie dni" }, ...Array.from({ length: days }, (_, i) => ({ value: i + 1, label: `Dzień ${i + 1}` }))]} />
        ) : <span />}
        <p className="text-xs text-muted">
          {pinnedCount} w planie na mapie{unpinned > 0 && ` · ${unpinned} bez pinezki`}
        </p>
      </div>

      {trip.locationVerified && (
        <div className="max-w-md">
          <PlaceSearch onPick={goTo} placeholder="Szukaj na mapie: lokal, ulica, atrakcja…" near={{ lat: trip.centerLat, lng: trip.centerLng }} />
        </div>
      )}

      <div className="relative isolate overflow-hidden rounded-2xl border border-line">
        <div ref={box} className="h-[62vh] min-h-[380px] w-full" />
        {!ready && <div className="absolute inset-0 grid place-items-center bg-sunken"><Loader2 className="size-6 animate-spin text-muted" /></div>}
        {ready && (
          <button type="button" onClick={locate} title="Moja lokalizacja" aria-label="Moja lokalizacja" className="absolute right-3 top-3 z-[500] grid size-9 place-items-center rounded-lg border border-line bg-panel text-ink shadow hover:text-brand">
            <LocateFixed className="size-4" />
          </button>
        )}
        {ready && !pin && !selected && (
          <div className="pointer-events-none absolute bottom-3 left-3 z-[500] flex items-center gap-1.5 rounded-full bg-panel/90 px-3 py-1.5 text-xs text-ink-2 shadow">
            <MousePointerClick className="size-3.5" /> Kliknij pinezkę po szczegóły albo mapę, żeby dodać punkt
          </div>
        )}
        {selected && <SelectedPanel key={selected.key} trip={trip} update={update} s={selected} onClose={() => setSelected(null)} />}
        {pin && <PinForm key={`${pin.lat},${pin.lng}`} pin={pin} days={days} defaultDay={filter === "all" ? 1 : filter} onClose={() => setPin(null)} onSave={(item) => { update((t) => addToPlan(t, item)); setPin(null); toast(`Dodano: ${item.title}`); }} />}
      </div>

      {trip.locationVerified && (
        <details className="text-sm">
          <summary className="cursor-pointer text-xs font-medium text-muted hover:text-ink">Zmień lokalizację podróży</summary>
          <div className="mt-2 max-w-md"><PlaceSearch onPick={setLocation} placeholder="Wyszukaj miasto lub region" /></div>
        </details>
      )}
    </div>
  );
}

function SelectedPanel({ trip, update, s, onClose }: { trip: Trip; update: TripUpdater; s: Selected; onClose: () => void }) {
  return (
    <div className="anim-rise absolute inset-x-3 bottom-3 z-[600] rounded-2xl border border-line bg-panel p-4 shadow-2xl sm:left-auto sm:w-96">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold leading-snug text-ink">{s.title}</p>
          <p className="mt-0.5 text-xs text-muted">{s.subtitle}</p>
        </div>
        <IconButton label="Zamknij" onClick={onClose}><X className="size-4" /></IconButton>
      </div>
      {s.details && <p className="mt-2 line-clamp-3 text-xs text-ink-2">{s.details}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {s.candidate && <AddToPlan trip={trip} update={update} candidate={s.candidate} />}
        <a href={`https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-chip px-2.5 py-1.5 text-xs font-medium text-ink-2 hover:text-ink">
          <MapPin className="size-3.5" /> Prowadź
        </a>
      </div>
      <LinkChips links={s.links} className="mt-2" />
    </div>
  );
}

function PinForm({
  pin,
  days,
  defaultDay,
  onClose,
  onSave,
}: {
  pin: { lat: number; lng: number; label: string | null; loading: boolean };
  days: number;
  defaultDay: number;
  onClose: () => void;
  onSave: (i: Trip["itinerary"][number]) => void;
}) {
  const [title, setTitle] = useState("");
  const [day, setDay] = useState(defaultDay);
  const [time, setTime] = useState("14:00");
  const [category, setCategory] = useState<ActivityCategory>("sightseeing");
  const name = title || pin.label || "";

  return (
    <div className="anim-rise absolute inset-x-3 bottom-3 z-[600] rounded-2xl border border-line bg-panel p-4 shadow-2xl sm:left-auto sm:w-80">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          onSave({ id: uid("it"), day, time, title: name.trim().slice(0, 300), location: pin.label ?? "", lat: +pin.lat.toFixed(6), lng: +pin.lng.toFixed(6), category, estimatedCost: 0, notes: "", done: false });
        }}
        className="space-y-2.5"
      >
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-1.5 text-sm font-semibold"><MapPin className="size-4 text-brand" /> Nowy punkt</p>
          <IconButton label="Zamknij" onClick={onClose}><X className="size-4" /></IconButton>
        </div>
        <Field label="Nazwa">
          <input className="field" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder={pin.loading ? "Sprawdzam adres…" : pin.label || "Co tu jest?"} maxLength={300} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <select className="field" value={day} onChange={(e) => setDay(Number(e.target.value))} aria-label="Dzień">
            {Array.from({ length: days }, (_, i) => <option key={i} value={i + 1}>Dzień {i + 1}</option>)}
          </select>
          <input type="time" className="field" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Godzina" />
        </div>
        <select className="field" value={category} onChange={(e) => setCategory(e.target.value as ActivityCategory)} aria-label="Kategoria">
          {Object.entries(ACTIVITY_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v.emoji} {v.label}</option>)}
        </select>
        <Button variant="primary" type="submit" className="w-full" disabled={!name.trim()}>Dodaj do planu</Button>
      </form>
    </div>
  );
}
