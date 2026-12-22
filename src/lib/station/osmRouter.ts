// @ts-nocheck — kod przeniesiony z TripHelper (czysty JS), działa na danych z warszawa-centralna.json.
// Trasy po prawdziwej sieci chodników z OpenStreetMap (z poziomami: 0 hala, -1 galerie, -2 perony).
import { escapeHtml } from "@/lib/validate";

export function createOsmRouter(data) {
  const N = data.nodes.length / 2;
  const ll = (i) => [data.nodes[2 * i], data.nodes[2 * i + 1]];
  const isLift = new Set(data.lifts);
  const adj = Array.from({ length: N }, () => []);
  const nodeLevels = Array.from({ length: N }, () => new Set());
  const flatLevels = Array.from({ length: N }, () => new Set()); // poziomy „po płaskim” (bez schodów)
  data.edges.forEach((e, k) => {
    const [a, b, kind, lv] = e;
    adj[a].push([b, k]); adj[b].push([a, k]);
    const L = data.levels[lv];
    for (const l of L.split(";")) { nodeLevels[a].add(l); nodeLevels[b].add(l); }
    if (kind === "flat" && !L.includes(";")) { flatLevels[a].add(L); flatLevels[b].add(L); }
  });

  function inPoly([la, lo], poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [yi, xi] = poly[i], [yj, xj] = poly[j];
      if ((yi > la) !== (yj > la) && lo < ((xj - xi) * (la - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  const platformOf = (i) => {
    if (!flatLevels[i].has("-2")) return null;
    const p = data.platforms.find((p) => inPoly(ll(i), p.polygon));
    return p ? p.n : null;
  };
  const platformNodes = {};
  // cel = punkt, który leży tylko na poziomie peronu (nie winda / łącznik poziomów)
  for (let i = 0; i < N; i++) {
    if (isLift.has(i) || flatLevels[i].size !== 1 || nodeLevels[i].size !== 1) continue;
    const p = platformOf(i);
    if (p) (platformNodes[p] ||= []).push(i);
  }

  const dist = ([a, b], [c, d]) => Math.hypot((d - b) * 68000, (c - a) * 111200);

  function snap(lat, lon, levels) {
    let best = -1, bd = Infinity;
    for (let i = 0; i < N; i++) {
      if (levels && !levels.some((l) => nodeLevels[i].has(l))) continue;
      const d = dist([lat, lon], ll(i));
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  function cost(e, opt) {
    const [, , kind, , , len] = e;
    let t;
    if (kind === "stairs") t = len / 0.5 + 10 + (opt.luggage ? 30 : 0);
    else if (kind === "escalator") t = len / 0.7 + 5 + (opt.luggage ? 10 : 0);
    else if (kind === "lift") t = len + 60;
    else t = len / 1.3;
    return t;
  }

  function route(from, targets, opt = {}) {
    const goal = new Set(targets);
    const d = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), prevE = new Int32Array(N).fill(-1);
    d[from] = 0;
    const heap = [[0, from]];
    const push = (x) => { heap.push(x); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    let end = -1;
    while (heap.length) {
      const [du, u] = pop();
      if (du > d[u]) continue;
      if (goal.has(u)) { end = u; break; }
      for (const [v, k] of adj[u]) {
        const e = data.edges[k];
        if (opt.noStairs && (e[2] === "stairs" || e[2] === "escalator")) continue;
        let c = cost(e, opt);
        if (isLift.has(v) || isLift.has(u)) c += 25; // czekanie na windę
        if (d[u] + c < d[v]) { d[v] = d[u] + c; prev[v] = u; prevE[v] = k; push([d[v], v]); }
      }
    }
    if (end < 0) return null;
    const path = [];
    for (let v = end; v !== from; v = prev[v]) path.unshift({ from: prev[v], to: v, e: data.edges[prevE[v]] });
    return { seconds: d[end] * (opt.slow ? 1.6 : 1), path, start: from, end };
  }

  /* ---------- instrukcje ---------- */
  const LEVEL_TXT = { "0": "poziom 0 – hala główna", "-1": "poziom -1 – galerie ze sklepami", "-2": "poziom -2 – perony", "-3": "poziom -3", "": "na zewnątrz", "-0.5": "półpiętro" };
  const lvNum = (s) => (s === "" ? 0 : parseFloat(s));
  const instr = (name) => escapeHtml(name.replace(/^Galeria (\S+)a$/, "Galerią $1ą"));
  const edgeLevel = (e) => data.levels[e[3]];

  function steps(r) {
    const norm = (l) => (l === "" ? "0" : l);
    // 1) klasyfikacja odcinków: płaskie (z poziomem) albo pionowe (schody / ruchome / winda)
    const segs = r.path.map((s) => {
      const kind = s.e[2], L = edgeLevel(s.e), single = !L.includes(";");
      if (kind === "flat" && !single) {
        const [a, b] = L.split(";").map(norm);
        return a === b ? { cat: "flat", lv: a, raw: L, s } : { cat: "ramp", lv: null, raw: L, s };
      }
      if (kind === "flat") return { cat: "flat", lv: norm(L), raw: L, s };
      if (kind === "stairs" && single) return { cat: "flat", lv: norm(L), raw: L, s, minor: true }; // kilka stopni w obrębie poziomu
      return { cat: kind, lv: null, raw: L, s };
    });
    // rampy (poziom „a;b”) dziedziczą poziom sąsiada
    let known = [...flatLevels[r.start]][0];
    known = known === undefined ? null : norm(known);
    for (const g of segs) { if (g.cat === "flat") { if (g.lv === null) g.lv = known; else known = g.lv; } }
    for (let i = segs.length - 1, k = null; i >= 0; i--) { const g = segs[i]; if (g.cat === "flat") { if (g.lv === null) g.lv = k; else k = g.lv; } }

    // 2) grupowanie
    const groups = [];
    let lastFlat = known !== null ? [...flatLevels[r.start]].map(norm)[0] : null;
    for (const sg of segs) {
      const e = sg.s.e, secs = cost(e, {});
      const g = groups[groups.length - 1];
      const nm = data.names[e[4]];
      if (sg.cat === "flat") {
        if (g && g.kind === "flat" && g.lv !== sg.lv && sg.lv !== null && g.lv !== null && isLift.has(sg.s.from)) {
          groups.push({ kind: "lift", from: g.lv, to: sg.lv, secs: 50, len: 0, at: sg.s.from, end: sg.s.from });
        }
        const h = groups[groups.length - 1];
        if (h && h.kind === "flat" && h.lv === sg.lv) {
          h.len += e[5]; h.secs += secs; h.end = sg.s.to; h.minor ||= sg.minor;
          if (nm) h.names[nm] = (h.names[nm] || 0) + e[5];
        } else {
          groups.push({ kind: "flat", lv: sg.lv, raw: sg.raw, len: e[5], secs, at: sg.s.from, end: sg.s.to, minor: !!sg.minor, names: nm ? { [nm]: e[5] } : {} });
        }
        lastFlat = sg.lv;
      } else if (g && g.kind === sg.cat) {
        g.len += e[5]; g.secs += secs; g.end = sg.s.to;
      } else {
        groups.push({ kind: sg.cat, from: lastFlat, raw: sg.raw, len: e[5], secs, at: sg.s.from, end: sg.s.to });
      }
    }
    groups.forEach((g, i) => {
      if (g.kind === "flat" || g.to !== undefined) return;
      const nxt = groups.slice(i + 1).find((x) => x.kind === "flat");
      g.next = nxt;
      g.to = nxt ? nxt.lv : g.raw.split(";").map(norm).find((l) => l !== g.from) ?? g.from;
    });

    // 3) tekst
    const lvTxt = (lv, raw) => (raw === "" ? "na zewnątrz" : LEVEL_TXT[lv] ?? `poziom ${lv}`);
    const out = [];
    groups.forEach((g, i) => {
      const next = groups[i + 1];
      if (g.kind === "flat") {
        const last = i === groups.length - 1;
        if (out.length && (last ? g.len < 15 : g.len < 6)) { out[out.length - 1].secs += g.secs; return; }
        const nm = Object.entries(g.names).sort((a, b) => b[1] - a[1])[0];
        const where = nm && nm[1] > g.len * 0.4 ? ` ${instr(nm[0])}` : "";
        const dest = !next ? "" : next.kind === "ramp" ? " do pochylni" : next.kind === "escalator" ? " do schodów ruchomych" : next.kind === "stairs" ? " do schodów" : next.kind === "lift" ? " do windy" : "";
        const minor = g.minor ? " Po drodze jest kilka stopni." : "";
        out.push({ type: "flat", text: `Idź${where} ok. ${Math.max(5, Math.round(g.len / 5) * 5)} m${dest} (${lvTxt(g.lv, g.raw)}).${minor}`, secs: g.secs, at: g.at });
      } else {
        const from = lvNum(g.from ?? "0"), to = lvNum(g.to);
        if (from === to) { out.push({ type: g.kind, text: g.kind === "lift" ? "Skorzystaj z windy." : "Pokonaj schody.", secs: g.secs, at: g.at }); return; }
        const down = to < from;
        const verb = g.kind === "lift" ? (down ? "Zjedź windą" : "Wjedź windą")
          : g.kind === "ramp" ? (down ? "Zejdź pochylnią (bez schodów)" : "Wejdź pochylnią (bez schodów)")
          : g.kind === "escalator" ? (down ? "Zjedź schodami ruchomymi" : "Wjedź schodami ruchomymi")
          : (down ? "Zejdź schodami" : "Wejdź schodami");
        const n = g.next || next;
        const plat = g.to === "-2" ? (n ? platformOf(n.at) || platformOf(n.end) : platformOf(r.end)) : null;
        out.push({ type: g.kind, text: `${verb} na ${plat ? `peron ${plat} (poziom -2)` : LEVEL_TXT[g.to] ?? `poziom ${g.to}`}.`, secs: g.secs, at: g.at });
      }
    });
    return out;
  }

  const polyline = (r) => [ll(r.start), ...r.path.map((s) => ll(s.to))];
  const levelOfStep = (s) => edgeLevel(s.e);

  // punkt na peronie najbliżej jego środka (start „wysiadłem na peronie N”)
  function platformCenterNode(n) {
    const poly = data.platforms.find((p) => p.n === n).polygon;
    const c = poly.reduce((a, p) => [a[0] + p[0] / poly.length, a[1] + p[1] / poly.length], [0, 0]);
    let best = -1, bd = Infinity;
    for (const i of platformNodes[n] || []) { const d = dist(c, ll(i)); if (d < bd) { bd = d; best = i; } }
    return best;
  }

  return { N, ll, snap, platformCenterNode, route, steps, polyline, platformNodes, platformOf, nodeLevels, levelOfStep, data };
}

