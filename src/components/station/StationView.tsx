"use client";

/**
 * Dworzec: jak dojść na peron (dawniej osobna aplikacja TripHelper).
 * Warszawa Centralna: trasy po prawdziwych korytarzach, schodach i windach z OpenStreetMap.
 * Dworzec demo: uproszczony plan SVG z przykładowym rozkładem jazdy.
 * Teksty instrukcji (z <b>) pochodzą z danych wbudowanych w aplikację, nie od użytkownika.
 */
import type * as Leaflet from "leaflet";
import { ArrowLeft, Loader2, TrainFront } from "lucide-react";
import Link from "next/link";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Card, cx, Segmented } from "@/components/ui";
import { createOsmRouter } from "@/lib/station/osmRouter";
import { buildStations } from "@/lib/station/stations";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Station = any;
type Target = { peron: number; tor: number | null; sector: string | null; train?: any };
type Step = { type: string; text: string; secs: number; at?: number };

const ICONS: Record<string, string> = { flat: "🚶", tunnel: "↔️", stairs: "🪜", escalator: "↘️", lift: "🛗", ramp: "♿" };
const STEP_FREE_BLOCKED = new Set(["stairs", "escalator"]);
const fmtTime = (d: Date) => d.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" });
const fmtDur = (s: number) => (s < 60 ? "< 1 min" : `${Math.round(s / 60)} min`);

const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem("th." + k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem("th." + k, v);
    } catch {
      /* brak miejsca */
    }
  },
};

/* ---------- Trasy na planie SVG (dworzec demo) ---------- */

type Opts = { noStairs: boolean; luggage: boolean; slow: boolean };

function svgRoute(station: Station, from: string, targets: string[], o: Opts) {
  const cost = (edge: any) => {
    const A = station.nodes[edge.a], B = station.nodes[edge.b];
    let t = edge.secs ?? Math.hypot(A.x - B.x, A.y - B.y) / station.pxPerSec;
    if (edge.type === "stairs") t += 20 + (o.luggage ? 45 : 0);
    if (edge.type === "escalator") t += 10 + (o.luggage ? 15 : 0);
    if (edge.type === "lift") t += 60;
    return t * (o.slow ? 1.6 : 1);
  };
  const adj: Record<string, any[]> = {};
  for (const edge of station.edges) {
    if (o.noStairs && STEP_FREE_BLOCKED.has(edge.type)) continue;
    const c = cost(edge);
    (adj[edge.a] ||= []).push({ to: edge.b, edge, dir: "fwd", c });
    (adj[edge.b] ||= []).push({ to: edge.a, edge, dir: "back", c });
  }
  const best: Record<string, number> = { [from]: 0 }, prev: Record<string, any> = {}, done = new Set<string>();
  for (;;) {
    let u: string | null = null;
    for (const k in best) if (!done.has(k) && (u === null || best[k] < best[u])) u = k;
    if (u === null) return null;
    if (targets.includes(u)) {
      const path: any[] = [];
      for (let v = u; prev[v]; v = prev[v].from) path.unshift(prev[v]);
      return { seconds: best[u], path, end: u };
    }
    done.add(u);
    for (const n of adj[u] || []) {
      const nd = best[u] + n.c;
      if (best[n.to] === undefined || nd < best[n.to]) {
        best[n.to] = nd;
        prev[n.to] = { from: u, to: n.to, edge: n.edge, dir: n.dir, c: n.c };
      }
    }
  }
}

function svgSteps(station: Station, route: any): Step[] {
  const steps: Step[] = [];
  for (let i = 0; i < route.path.length; i++) {
    const p = route.path[i];
    const text = p.dir === "fwd" ? p.edge.fwd : p.edge.back;
    if (p.edge.type === "tunnel" && !text) {
      let j = i, secs = 0;
      while (j < route.path.length && route.path[j].edge.type === "tunnel" && !route.path[j].edge.fwd) secs += route.path[j++].c;
      const last = station.nodes[route.path[j - 1].to];
      steps.push({ type: "tunnel", text: `Idź ${station.tunnelName} ${last.via || "dalej"}.`, secs });
      i = j - 1;
      continue;
    }
    if (!text || p.edge.quiet) {
      if (steps.length) steps[steps.length - 1].secs += p.c;
      continue;
    }
    steps.push({ type: p.edge.type, text, secs: p.c });
  }
  return steps;
}

function svgMap(S: Station, start: string, route: any, target: Target | null): string {
  const N = S.nodes, W = S.width, H = S.height;
  let svg = `<rect x="0" y="0" width="${W}" height="${H}" class="bgr"/>`;
  for (const p of S.platforms)
    for (const tr of p.tracks) {
      const hl = target && (tr.no ? target.tor === tr.no : target.peron === p.n);
      svg += `<line x1="0" x2="${W}" y1="${tr.y}" y2="${tr.y}" class="track ${hl ? "hl" : ""}"/>`;
      if (tr.no) svg += `<text x="4" y="${tr.y - 3}" class="tlbl ${hl ? "hl" : ""}">tor ${tr.no}</text>`;
    }
  svg += S.decor;
  for (const p of S.platforms) {
    const hl = target && target.peron === p.n;
    svg += `<rect x="20" y="${p.y - 10}" width="${W - 40}" height="20" rx="4" class="plat ${hl ? "hl" : ""}"/>`;
    svg += `<text x="24" y="${p.y + 4}" class="plbl">P${p.n}</text>`;
    for (const [s, x] of Object.entries(S.sectors)) {
      const sh = hl && target!.sector === s;
      svg += `<text x="${x}" y="${p.y + 4}" class="sec ${sh ? "hl" : ""}" text-anchor="middle">${s}</text>`;
    }
  }
  if (route && route.path.length) {
    const pts = [N[route.path[0].from], ...route.path.map((p: any) => N[p.to])];
    const d = pts.map((p: any, i: number) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" ");
    svg += `<path d="${d}" class="route-bg"/><path d="${d}" class="route"/>`;
  }
  const st = N[start];
  if (st) svg += `<circle cx="${st.x}" cy="${st.y}" r="7" class="me"/><text x="${st.x + 9}" y="${st.y - 6}" class="melbl">Ty</text>`;
  if (route) {
    const en = N[route.end];
    svg += `<g transform="translate(${en.x} ${en.y})"><path d="M0,0 C-8,-12 -8,-22 0,-22 C8,-22 8,-12 0,0Z" class="pin"/><circle cy="-16" r="3" fill="#fff"/></g>`;
  }
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Plan dworca ${S.name} z zaznaczoną trasą">${svg}</svg>`;
}

function finalText(station: Station, t: Target) {
  const torTxt = t.tor
    ? `, pociąg odjedzie z <b>toru ${t.tor}</b> – numer toru jest na tabliczkach i monitorach po obu stronach peronu`
    : ", sprawdź na monitorze nad peronem, z której strony (toru) odjeżdża Twój pociąg";
  const secTxt = t.sector ? `, stań w <b>sektorze ${t.sector}</b>` : station.real ? ". Sektor dla swojego wagonu znajdziesz na tablicy składu na środku peronu" : "";
  return `Jesteś na miejscu: <b>peron ${t.peron}</b>${torTxt}${secTxt}.`;
}

const LEVEL_COLOR = (raw: string) => {
  const lv = Math.min(...raw.split(";").map((x) => (x === "" ? 0 : parseFloat(x))));
  return lv <= -2 ? "#e8710a" : lv < 0 ? "#9334e6" : "#1a73e8";
};

/* ---------- Widok ---------- */

export function StationView() {
  const [stations, setStations] = useState<Station[] | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    import("@/lib/station/warszawa-centralna.json")
      .then((m) => setStations(buildStations((m as any).default ?? m)))
      .catch(() => setLoadError(true));
  }, []);

  return (
    <div className="station mx-auto max-w-2xl px-4 pb-16 sm:px-6">
      <header className="flex items-center justify-between gap-3 py-5">
        <Link href="/" className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-muted hover:bg-chip hover:text-ink">
          <ArrowLeft className="size-4" /> Podróże
        </Link>
        <span className="flex items-center gap-2 font-display text-lg font-semibold">
          <TrainFront className="size-5 text-brand" /> Dworzec
        </span>
      </header>
      {loadError ? (
        <p className="text-sm text-bad">Nie udało się wczytać planu dworca. Odśwież stronę.</p>
      ) : !stations ? (
        <div className="grid place-items-center py-20"><Loader2 className="size-6 animate-spin text-muted" /></div>
      ) : (
        <StationApp stations={stations} />
      )}
    </div>
  );
}

function StationApp({ stations }: { stations: Station[] }) {
  const [stationId, setStationId] = useState<string>(stations[0].id);
  const station = stations.find((s) => s.id === stationId) ?? stations[0];
  const osm = station.kind === "osm";
  const [start, setStart] = useState<string>("");
  const [opts, setOpts] = useState<Opts>({ noStairs: false, luggage: false, slow: false });
  const [mode, setMode] = useState<"board" | "manual">("board");
  const [target, setTarget] = useState<Target | null>(null);
  const [form, setForm] = useState({ peron: "", tor: "", sector: "", toronly: "", boardSector: "" });
  const [formErr, setFormErr] = useState("");
  const [gps, setGps] = useState<{ pos?: [number, number, number]; error?: string; waiting?: boolean }>({});
  const [now, setNow] = useState(() => new Date());
  const [activeStep, setActiveStep] = useState<number | null>(null);
  const resultRef = useRef<HTMLElement>(null);
  const [initialized, setInitialized] = useState(false);

  // Start: zapamiętane ustawienia + link z gotowym celem, np. /dworzec#stacja=waw-centralna&start=south&peron=3&tor=4
  useEffect(() => {
    const hash = Object.fromEntries(new URLSearchParams(window.location.hash.slice(1)));
    const sid = stations.some((s) => s.id === hash.stacja) ? hash.stacja : stations.some((s) => s.id === store.get("station")) ? store.get("station")! : stations[0].id;
    const st = stations.find((s) => s.id === sid);
    setStationId(sid);
    setOpts({ noStairs: hash.bezschodow === "1" || store.get("noStairs") === "1", luggage: store.get("luggage") === "1", slow: store.get("slow") === "1" });
    setStart(st.starts.some((x: any) => x.id === hash.start) ? hash.start : defaultStart(st));
    if (hash.peron && st.platforms.some((p: any) => p.n == hash.peron)) setTarget({ peron: +hash.peron, tor: hash.tor ? +hash.tor : null, sector: hash.sektor || null });
    setMode(st.departures ? "board" : "manual");
    setInitialized(true);
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, [stations]);

  function defaultStart(st: Station) {
    const saved = store.get("start." + st.id);
    return st.starts.some((s: any) => s.id === saved && !s.gps) ? saved! : st.starts.find((s: any) => !s.gps).id;
  }

  function chooseStation(id: string) {
    const st = stations.find((s) => s.id === id);
    store.set("station", id);
    setStationId(id);
    setStart(defaultStart(st));
    setTarget(null);
    setForm({ peron: "", tor: "", sector: "", toronly: "", boardSector: "" });
    setMode(st.departures ? "board" : "manual");
  }

  function setOpt(k: keyof Opts, v: boolean) {
    store.set(k, v ? "1" : "0");
    setOpts((o) => ({ ...o, [k]: v }));
  }

  function chooseTarget(t: Target) {
    setTarget(t);
    setActiveStep(null);
    setTimeout(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }

  function submitManual(e: React.FormEvent) {
    e.preventDefault();
    let p = form.peron, t = form.tor;
    if (!p && form.toronly) [p, t] = form.toronly.split("|");
    if (!p) return setFormErr("Wybierz numer peronu z biletu lub tablicy.");
    setFormErr("");
    chooseTarget({ peron: +p, tor: t ? +t : null, sector: form.sector || null });
  }

  // GPS: pytamy dopiero, gdy ktoś wybierze „Moja lokalizacja”.
  const requestGps = useCallback(() => {
    if (!navigator.geolocation) return setGps({ error: "Ta przeglądarka nie udostępnia lokalizacji." });
    setGps({ waiting: true });
    navigator.geolocation.getCurrentPosition(
      (pos) => setGps({ pos: [pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy] }),
      (err) =>
        setGps({
          error: err.code === 1 ? "Nie masz zgody na lokalizację – zezwól na nią w przeglądarce albo wybierz miejsce z listy." : "Nie udało się ustalić lokalizacji (pod ziemią GPS często nie działa). Wybierz miejsce z listy.",
        }),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 }
    );
  }, []);
  useEffect(() => {
    if (start === "gps" && !gps.pos && !gps.error && !gps.waiting) requestGps();
  }, [start, gps, requestGps]);

  const departures = useMemo(() => (station.departures ? station.departures(now, 8) : null), [station, now]);

  // ---------- Wyznaczenie trasy ----------
  const plan = useMemo(() => {
    if (!initialized || !start) return null;
    if (!osm) {
      if (!station.nodes[start]) return null;
      if (!target) return { kind: "svg" as const, route: null, steps: [] as Step[], msg: "" };
      const targets = target.sector ? [`S${target.peron}${target.sector}`] : [`P${target.peron}a`, `P${target.peron}b`];
      const route = targets.includes(start) ? { seconds: 0, path: [], end: start } : svgRoute(station, start, targets, opts);
      return { kind: "svg" as const, route, steps: route && route.path.length ? svgSteps(station, route) : [], msg: "" };
    }
    const R = (station.router ||= createOsmRouter(station.osm));
    const s = station.starts.find((x: any) => x.id === start);
    if (!s) return null;
    let from: { node: number; ll: [number, number]; label: string } | null = null;
    let msg = "";
    if (s.platform) {
      const n = R.platformCenterNode(s.platform);
      from = { node: n, ll: R.ll(n), label: s.label };
    } else if (!s.gps) {
      from = { node: R.snap(s.lat, s.lon, s.levels), ll: [s.lat, s.lon], label: s.label };
    } else if (gps.pos) {
      const [lat, lon, acc] = gps.pos;
      const far = Math.hypot((lat - station.center[0]) * 111200, (lon - station.center[1]) * 68000);
      if (far > 500) {
        // daleko od dworca: trasa od najbliższego wejścia + link do nawigacji pieszej
        const ent = station.starts.filter((x: any) => x.lat && x.levels);
        const best = ent.reduce((a: any, b: any) => (Math.hypot(a.lat - lat, (a.lon - lon) * 0.61) < Math.hypot(b.lat - lat, (b.lon - lon) * 0.61) ? a : b));
        msg = `Jesteś ok. ${(far / 1000).toFixed(1)} km od dworca. Trasa poniżej zaczyna się od wejścia: <b>${best.label}</b>.<br><a class="gmaps" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/dir/?api=1&destination=${best.lat},${best.lon}&travelmode=walking">Prowadź mnie do tego wejścia (Google Maps) ↗</a>`;
        from = { node: R.snap(best.lat, best.lon, best.levels), ll: [best.lat, best.lon], label: best.label };
      } else {
        if (acc > 60) msg = `Lokalizacja jest niedokładna (±${Math.round(acc)} m). Jeśli trasa wygląda dziwnie, wybierz miejsce z listy.`;
        from = { node: R.snap(lat, lon, ["0", ""]), ll: [lat, lon], label: "Twoja lokalizacja" };
      }
    } else {
      msg = gps.error ?? "Szukam Twojej lokalizacji…";
    }
    if (!from || !target) return { kind: "osm" as const, R, from, route: null, steps: [] as Step[], msg };
    const targets = R.platformNodes[target.peron] || [];
    const route = targets.includes(from.node) ? { seconds: 0, path: [], start: from.node, end: from.node } : R.route(from.node, targets, opts);
    return { kind: "osm" as const, R, from, route, steps: route ? (R.steps(route) as Step[]) : [], msg };
  }, [initialized, station, osm, start, target, opts, gps]);

  // ---------- Mapa Leaflet (Warszawa Centralna) ----------
  const mapEl = useRef<HTMLDivElement>(null);
  const leaflet = useRef<{ L: typeof Leaflet; map: Leaflet.Map; layers: Leaflet.LayerGroup } | null>(null);
  const stepMarkers = useRef<Leaflet.Marker[]>([]);
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    if (!osm || !mapEl.current) return;
    let alive = true;
    import("leaflet").then((mod) => {
      if (!alive || !mapEl.current || leaflet.current) return;
      const L = (mod as any).default ?? mod;
      const map = L.map(mapEl.current, { zoomControl: true, maxZoom: 21 }).setView(station.center, 18);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 21,
        maxNativeZoom: 19,
        attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> · trasy i perony: © OpenStreetMap (ODbL)',
      }).addTo(map);
      leaflet.current = { L, map, layers: L.layerGroup().addTo(map) };
      setMapReady(true);
    });
    return () => {
      alive = false;
      leaflet.current?.map.remove();
      leaflet.current = null;
      setMapReady(false);
    };
  }, [osm, station]);

  useEffect(() => {
    const lf = leaflet.current;
    if (!lf || !plan || plan.kind !== "osm") return;
    const { L, map, layers } = lf;
    layers.clearLayers();
    stepMarkers.current = [];
    const o = station.osm;
    const t = target;
    const label = (ll: any, html: string, cls: string) => L.marker(ll, { interactive: false, icon: L.divIcon({ className: "lbl-icon", html: `<span class="${cls}">${html}</span>`, iconSize: [0, 0] }) });
    const pointAlong = (line: [number, number][], frac: number) => {
      const seg: number[] = [];
      let total = 0;
      for (let i = 0; i < line.length - 1; i++) {
        const d = Math.hypot(line[i + 1][0] - line[i][0], (line[i + 1][1] - line[i][1]) * 0.61);
        seg.push(d);
        total += d;
      }
      let want = total * frac;
      for (let i = 0; i < seg.length; i++) {
        if (want <= seg[i]) {
          const f = want / seg[i];
          return [line[i][0] + (line[i + 1][0] - line[i][0]) * f, line[i][1] + (line[i + 1][1] - line[i][1]) * f];
        }
        want -= seg[i];
      }
      return line[line.length - 1];
    };
    const meDot = (ll: any, title: string) => L.marker(ll, { title, icon: L.divIcon({ className: "lbl-icon", html: '<div class="me-dot"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }) });

    L.polygon(o.hall, { color: "#1a73e8", weight: 1.5, fillOpacity: 0.07 }).bindTooltip("Hala główna (poziom 0)").addTo(layers);
    for (const g of o.galleries) L.polygon(g.polygon, { color: "#9334e6", weight: 1, dashArray: "4 3", fillOpacity: 0.06 }).bindTooltip(`${g.name} (poziom -1)`).addTo(layers);
    for (const p of o.platforms) {
      const hl = t && t.peron === p.n;
      L.polygon(p.polygon, { color: hl ? "#e8710a" : "#80868b", weight: hl ? 2 : 1, fillColor: hl ? "#fbbc04" : "#bdc1c6", fillOpacity: hl ? 0.6 : 0.35 })
        .bindTooltip(`Peron ${p.n} – tory ${p.tracks.join(" i ")} (poziom -2)`)
        .addTo(layers);
      for (const e of p.edges) {
        const th = hl && t!.tor === e.track;
        L.polyline(e.line, { color: th ? "#d93025" : "#5f6368", weight: th ? 4 : 1.5, opacity: 0.85 }).addTo(layers);
      }
    }
    for (const p of o.platforms) {
      const hl = t && t.peron === p.n;
      const c = p.polygon.reduce((a: number[], q: number[]) => [a[0] + q[0] / p.polygon.length, a[1] + q[1] / p.polygon.length], [0, 0]);
      label(c, `Peron ${p.n}`, "plat-lbl" + (hl ? " hl" : "")).addTo(layers);
      for (const e of p.edges) {
        const th = hl && t!.tor === e.track;
        label(pointAlong(e.line, 0.22), `tor ${e.track}`, "trk-lbl" + (th ? " hl" : "")).addTo(layers);
      }
    }
    const { R, from, route, steps } = plan;
    if (!from) {
      map.setView(station.center, 18);
      return;
    }
    meDot(from.ll, from.label).bindTooltip(from.label).addTo(layers);
    if (!t || !route) {
      map.setView(t ? station.center : from.ll, 18);
      return;
    }
    const runs: { c: string; pts: any[] }[] = [];
    for (const s of route.path) {
      const c = LEVEL_COLOR(o.levels[s.e[3]]);
      const last = runs[runs.length - 1];
      if (last && last.c === c) last.pts.push(R.ll(s.to));
      else runs.push({ c, pts: [R.ll(s.from), R.ll(s.to)] });
    }
    const nodeLL = R.ll(from.node);
    const dist = Math.hypot((from.ll[0] - nodeLL[0]) * 111200, (from.ll[1] - nodeLL[1]) * 68000);
    if (dist > 3) L.polyline([from.ll, nodeLL], { color: "#5f6368", weight: 3, dashArray: "2 6" }).addTo(layers);
    for (const r of runs) L.polyline(r.pts, { color: "#fff", weight: 10, opacity: 0.95, lineCap: "round", lineJoin: "round" }).addTo(layers);
    for (const r of runs) L.polyline(r.pts, { color: r.c, weight: 6, opacity: 1, lineCap: "round", lineJoin: "round" }).addTo(layers);
    steps.forEach((s, i) => {
      const m = L.marker(R.ll(s.at), { icon: L.divIcon({ className: "lbl-icon", html: `<div class="step-pin">${i + 1}</div>`, iconSize: [22, 22], iconAnchor: [11, 11] }) })
        .bindPopup(`<b>${i + 1}.</b> ${s.text}`)
        .addTo(layers);
      m.on("click", () => setActiveStep(i));
      stepMarkers.current.push(m);
    });
    meDot(from.ll, from.label).addTo(layers);
    L.marker(R.ll(route.end), {
      title: `Peron ${t.peron}`,
      icon: L.divIcon({
        className: "lbl-icon",
        iconSize: [30, 40],
        iconAnchor: [15, 40],
        html: '<svg width="30" height="40" viewBox="0 0 30 40"><path d="M15 39C15 39 2 23 2 14a13 13 0 0 1 26 0c0 9-13 25-13 25z" fill="#ea4335" stroke="#b31412" stroke-width="1.5"/><circle cx="15" cy="14" r="5" fill="#fff"/></svg>',
      }),
    })
      .bindPopup(finalText(station, t))
      .addTo(layers);
    const pts = [from.ll, ...route.path.map((s: any) => R.ll(s.to))];
    map.fitBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 19 });
  }, [plan, mapReady, station, target]);

  useEffect(() => {
    stepMarkers.current.forEach((m, k) => m.getElement()?.querySelector(".step-pin")?.classList.toggle("act", k === activeStep));
  }, [activeStep, plan]);

  function flyToStep(i: number) {
    setActiveStep(i);
    const m = stepMarkers.current[i];
    const lf = leaflet.current;
    if (!m || !lf) return;
    mapEl.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    lf.map.flyTo(m.getLatLng(), 20, { duration: 0.8 });
    setTimeout(() => m.openPopup(), 850);
  }

  // ---------- Czas dojścia ----------
  const timeInfo = (() => {
    if (!target || !plan) return "";
    if (plan.kind === "osm" && !plan.from) return "Czekam na lokalizację…";
    if (!plan.route)
      return opts.noStairs
        ? "Nie znaleziono trasy <b>bez schodów</b> z tego miejsca. Spróbuj wyłączyć tę opcję albo wybierz inne miejsce startu."
        : "Nie znaleziono trasy z tymi ustawieniami.";
    const walk = plan.route.seconds + 60; // zapas na tłum i orientację
    let info = `Dojście zajmie ok. <b>${fmtDur(walk)}</b>.`;
    if (target.train) {
      const left = (target.train.real - now.getTime()) / 1000;
      const spare = left - walk;
      const cls = spare > 300 ? "bg-ok" : spare > 0 ? "bg-warn" : "bg-bad";
      const msg = spare > 300 ? "Spokojnie zdążysz." : spare > 0 ? "Zdążysz, ale nie zwlekaj!" : "Będzie ciężko – idź od razu!";
      info += ` Do odjazdu: <b>${fmtDur(Math.max(0, left))}</b>. <span class="pill ${cls}">${msg}</span>`;
    }
    return info;
  })();

  const sectorOptions = Object.keys(station.sectors);
  const platform = station.platforms.find((x: any) => String(x.n) === form.peron);
  const freeTor = station.real && !station.tracksKnown;

  return (
    <div className="space-y-3">
      <Card className="p-4 sm:p-5">
        <h2 className="mb-3 flex items-center gap-2 font-display text-base font-semibold"><span className="step-num">1</span> Dworzec i miejsce, gdzie jesteś</h2>
        <label className="block text-xs font-medium text-muted">
          Dworzec
          <select className="field mt-1" value={station.id} onChange={(e) => chooseStation(e.target.value)}>
            {stations.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
        <span className={cx("mt-2 inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold", station.real ? "bg-ok/12 text-ok" : "bg-warn/12 text-warn")}>
          {osm ? "prawdziwy dworzec · mapa i trasy z OpenStreetMap" : station.real ? "prawdziwy dworzec · schemat uproszczony" : "fikcyjny dworzec demo"}
        </span>
        <label className="mt-3 block text-xs font-medium text-muted">
          Gdzie jesteś?
          <select
            className="field mt-1"
            value={start}
            onChange={(e) => {
              setStart(e.target.value);
              store.set("start." + station.id, e.target.value);
              if (e.target.value === "gps") setGps({});
            }}
          >
            {station.starts.map((s: any) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
        </label>
        <div className="mt-3 flex flex-wrap gap-2">
          {(
            [
              ["noStairs", "♿ Bez schodów"],
              ["luggage", "🧳 Duży bagaż"],
              ["slow", "🐢 Idę wolniej"],
            ] as const
          ).map(([k, l]) => (
            <label key={k} className={cx("flex cursor-pointer select-none items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm", opts[k] ? "border-brand bg-brand-soft text-brand-ink" : "border-line text-ink-2")}>
              <input type="checkbox" className="accent-[var(--brand)]" checked={opts[k]} onChange={(e) => setOpt(k, e.target.checked)} /> {l}
            </label>
          ))}
        </div>
      </Card>

      <Card className="p-4 sm:p-5">
        <h2 className="mb-3 flex items-center gap-2 font-display text-base font-semibold"><span className="step-num">2</span> Dokąd jedziesz?</h2>
        <Segmented
          value={mode}
          onChange={setMode}
          className="mb-3"
          options={[
            { value: "board" as const, label: departures ? "Tablica odjazdów" : "Sprawdź odjazdy" },
            { value: "manual" as const, label: "Znam peron" },
          ]}
        />
        {mode === "board" &&
          (departures ? (
            <div>
              <label className="mb-2 block text-xs font-medium text-muted">
                Sektor (opcjonalnie)
                <select className="field mt-1" value={form.boardSector} onChange={(e) => setForm({ ...form, boardSector: e.target.value })}>
                  <option value="">nie wiem</option>
                  {sectorOptions.map((s) => <option key={s}>{s}</option>)}
                </select>
              </label>
              <ul className="divide-y divide-line">
                {departures.map((d: any) => (
                  <li key={d.key}>
                    <button
                      type="button"
                      onClick={() => chooseTarget({ peron: d.peron, tor: d.tor, sector: form.boardSector || null, train: d })}
                      className={cx("grid w-full grid-cols-[58px_1fr_52px] items-center gap-2.5 px-1 py-2.5 text-left hover:bg-brand-soft", target?.train?.key === d.key && "bg-brand-soft shadow-[inset_3px_0_var(--brand)]")}
                    >
                      <span className="font-bold tabular-nums">
                        {fmtTime(d.time)}
                        {d.delay ? <small className="block font-semibold text-bad">+{d.delay}′</small> : null}
                      </span>
                      <span>
                        <b>{d.to}</b>
                        <small className="block text-xs text-muted">{d.cat} {d.no} · przez {d.via}</small>
                      </span>
                      <span className="text-center">
                        <b className="text-xl text-brand-ink">{d.peron}</b>
                        <small className="block text-xs text-muted">tor {d.tor}</small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted">Stuknij w swój pociąg, żeby zobaczyć drogę.</p>
            </div>
          ) : (
            <div className="text-sm">
              <p>Aktualny peron sprawdź w jednym z tych miejsc:</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {(station.departuresLinks || []).map((l: any) => (
                  <li key={l.url}><a className="font-medium text-brand-ink hover:underline" href={l.url} target="_blank" rel="noopener noreferrer">{l.label} ↗</a></li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted">Potem wróć tu, otwórz zakładkę <b>„Znam peron”</b> i wpisz numer peronu.</p>
            </div>
          ))}
        {mode === "manual" && (
          <form onSubmit={submitManual}>
            <div className="grid grid-cols-3 gap-2">
              <label className="text-xs font-medium text-muted">
                Peron
                <select className="field mt-1" value={form.peron} onChange={(e) => setForm({ ...form, peron: e.target.value, tor: "" })}>
                  <option value="">—</option>
                  {station.platforms.map((p: any) => <option key={p.n}>{p.n}</option>)}
                </select>
              </label>
              <label className="text-xs font-medium text-muted">
                Tor
                {freeTor ? (
                  <input className="field mt-1" type="number" min={1} max={30} inputMode="numeric" placeholder="z tablicy" value={form.tor} onChange={(e) => setForm({ ...form, tor: e.target.value })} />
                ) : (
                  <select className="field mt-1" value={form.tor} onChange={(e) => setForm({ ...form, tor: e.target.value })}>
                    <option value="">nie wiem</option>
                    {(platform ? platform.tracks.filter((t: any) => t.no) : []).map((t: any) => <option key={t.no}>{t.no}</option>)}
                  </select>
                )}
              </label>
              <label className="text-xs font-medium text-muted">
                Sektor
                <select className="field mt-1" value={form.sector} onChange={(e) => setForm({ ...form, sector: e.target.value })}>
                  <option value="">nie wiem</option>
                  {sectorOptions.map((s) => <option key={s}>{s}</option>)}
                </select>
              </label>
            </div>
            <p className="mt-2 text-xs text-muted">
              Sektor ({station.sectorWord}) odczytasz z {station.real ? <b>tablicy składu pociągu</b> : "tablicy składu pociągu"}
              {station.real ? " na środku peronu albo w aplikacji przewoźnika." : " na peronie."}
            </p>
            {!freeTor && (
              <label className="mt-2 block text-xs font-medium text-muted">
                …albo znam tylko numer <b>toru</b>:
                <select className="field mt-1" value={form.toronly} onChange={(e) => setForm({ ...form, toronly: e.target.value })}>
                  <option value="">—</option>
                  {station.platforms.flatMap((p: any) => p.tracks.filter((t: any) => t.no).map((t: any) => <option key={`${p.n}|${t.no}`} value={`${p.n}|${t.no}`}>tor {t.no}</option>))}
                </select>
              </label>
            )}
            {formErr && <p className="mt-2 text-sm text-bad">{formErr}</p>}
            <button type="submit" className="mt-3 w-full rounded-xl bg-brand px-4 py-3 font-semibold text-on-brand hover:bg-brand-hover">Pokaż drogę →</button>
          </form>
        )}
      </Card>

      {target && (
        <section ref={resultRef} className="scroll-mt-4 rounded-2xl border-2 border-brand bg-panel p-4 sm:p-5">
          <div className="flex gap-2.5">
            {[
              ["PERON", target.peron],
              ["TOR", target.tor ?? "?"],
              ...(target.sector ? [["SEKTOR", target.sector]] : []),
            ].map(([k, v]) => (
              <div key={k} className="flex-1 rounded-xl bg-brand-soft p-2 text-center">
                <small className="block text-[11px] tracking-widest text-muted">{k}</small>
                <b className="text-4xl leading-tight text-brand-ink">{v}</b>
              </div>
            ))}
          </div>
          {target.train && (
            <p className="mt-3 text-sm">
              {target.train.cat} {target.train.no} → <b>{target.train.to}</b>, odjazd {fmtTime(target.train.time)}
              {target.train.delay ? <span className="font-semibold text-bad"> (opóźniony +{target.train.delay} min → {fmtTime(target.train.real)})</span> : null}
            </p>
          )}
          <p className="mt-2 text-sm" dangerouslySetInnerHTML={{ __html: timeInfo }} />
          {plan?.route && (
            <ol className="mt-3">
              {plan.steps.map((s, i) => (
                <li
                  key={i}
                  onClick={osm ? () => flyToStep(i) : undefined}
                  className={cx("flex gap-2.5 border-t border-dashed border-line px-1 py-2.5 text-sm", osm && "cursor-pointer rounded-lg hover:bg-brand-soft", activeStep === i && "bg-brand-soft")}
                >
                  <span className="w-7 shrink-0 text-center text-xl">{ICONS[s.type] || "🚶"}</span>
                  <span>
                    {osm && <b>{i + 1}. </b>}
                    <span dangerouslySetInnerHTML={{ __html: s.text }} />
                    <small className="block text-xs text-muted">{fmtDur(s.secs)}</small>
                  </span>
                </li>
              ))}
              <li className="flex gap-2.5 border-t border-dashed border-line px-1 py-2.5 text-sm font-medium">
                <span className="w-7 shrink-0 text-center text-xl">📍</span>
                <span dangerouslySetInnerHTML={{ __html: finalText(station, target) }} />
              </li>
            </ol>
          )}
        </section>
      )}

      <Card className="p-4 sm:p-5">
        <h2 className="mb-3 font-display text-base font-semibold">🗺️ Mapa</h2>
        {osm ? (
          <>
            <div ref={mapEl} className="station-map" />
            <p className="mt-2 flex flex-wrap items-center gap-1 text-xs text-muted">
              <span className="ln" style={{ background: "#1a73e8" }} /> ulica / hala (0)
              <span className="ln" style={{ background: "#9334e6" }} /> galerie (-1)
              <span className="ln" style={{ background: "#e8710a" }} /> perony (-2)
            </p>
          </>
        ) : (
          <>
            <div className="station-svg" dangerouslySetInnerHTML={{ __html: svgMap(station, start, plan?.kind === "svg" ? plan.route : null, target) }} />
            <p className="mt-2 flex items-center gap-1.5 text-xs text-muted">
              <span className="inline-block size-2.5 rounded-full bg-ok" /> Ty <span className="ml-2 inline-block size-2.5 rounded-full bg-bad" /> Cel
              <span className="ml-2 inline-block size-2.5 rounded-full bg-brand" /> Trasa
            </p>
          </>
        )}
        {plan?.msg && <p className="mt-2 text-xs text-muted" dangerouslySetInnerHTML={{ __html: plan.msg }} />}
      </Card>

      <Card className="p-4 sm:p-5">
        <h2 className="mb-2 font-display text-base font-semibold">ℹ️ O tym dworcu</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink-2">
          {station.info.map((t: string, i: number) => <li key={i} dangerouslySetInnerHTML={{ __html: t }} />)}
        </ul>
        {station.sources && (
          <p className="mt-3 text-xs text-muted">
            Źródła planu:{" "}
            {station.sources.map((u: string, i: number) => (
              <React.Fragment key={u}>
                {i > 0 && ", "}
                <a className="text-brand-ink hover:underline" href={u} target="_blank" rel="noopener noreferrer">{new URL(u).hostname}</a>
              </React.Fragment>
            ))}
          </p>
        )}
      </Card>

      <Card className="p-4 sm:p-5">
        <h2 className="mb-1 font-display text-base font-semibold">💡 Warto wiedzieć</h2>
        {[
          ["Peron to nie to samo co tor!", "<b>Peron</b> to miejsce, na którym stoisz. <b>Tor</b> to szyny, po których przyjeżdża pociąg. Przy jednym peronie są zwykle dwa tory, po obu stronach. Na tablicy i bilecie często widać np. „peron 3, tor 5”: idź na peron 3 i stań po tej stronie, gdzie na tabliczce jest numer 5."],
          ["Co to są sektory?", "Na długich peronach wiszą tablice z literami albo cyframi (na Warszawie Centralnej sektory 1–4). Tablica składu pociągu pokazuje, w którym sektorze zatrzyma się Twój wagon. Stań w dobrym sektorze, a nie będziesz biegać wzdłuż pociągu."],
          ["Peron zmieniony w ostatniej chwili?", "Słuchaj komunikatów i patrz na monitory. Zmiany peronu zdarzają się, zwłaszcza przy opóźnieniach. Wtedy wróć do aplikacji i wpisz nowy peron."],
          ["Podróżuję z wózkiem lub na wózku", "Zaznacz „Bez schodów”, a trasa poprowadzi przez windy. Możesz też zamówić bezpłatną asystę dla osób z niepełnosprawnościami (najlepiej min. 48 h wcześniej)."],
        ].map(([q, a], i) => (
          <details key={q} open={i === 0} className="border-t border-line py-2.5 first-of-type:border-t-0">
            <summary className="cursor-pointer text-sm font-semibold">{q}</summary>
            <p className="mt-2 text-sm text-muted" dangerouslySetInnerHTML={{ __html: a }} />
          </details>
        ))}
      </Card>

      <p className="text-center text-xs text-muted">
        {station.real
          ? "Trasy wyznaczane z danych OpenStreetMap – mogą się różnić od stanu na miejscu (remonty, nieczynne windy). Aktualny peron sprawdzaj zawsze na tablicach i w komunikatach."
          : "Wersja demonstracyjna – plan dworca i rozkład są wymyślone."}
      </p>
    </div>
  );
}
