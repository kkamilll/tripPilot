// Buduje src/lib/station/warszawa-centralna.json z surowych danych OpenStreetMap (tools/station/osm-raw/*.json).
// Uruchom: node tools/station/build-centralna.cjs
// Dane © współtwórcy OpenStreetMap, licencja ODbL.
const fs = require("fs");
const path = require("path");
const raw = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, "osm-raw", f), "utf8"));

const net = raw("net.json"), rels = raw("rg.json"), edgesRaw = raw("pw.json"), geo = raw("geo.json");

const WALK = /^(footway|steps|corridor|pedestrian|path|elevator|living_street)$/;
const key = (p) => p.lat.toFixed(7) + "," + p.lon.toFixed(7);
const R = 6371000, rad = Math.PI / 180;
const meters = (a, b) => {
  const x = (b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad), y = (b.lat - a.lat) * rad;
  return Math.hypot(x, y) * R;
};

/* ---------- graf pieszy ---------- */
const nodeIdx = new Map(), nodes = [];
const nid = (p) => {
  const k = key(p);
  if (!nodeIdx.has(k)) { nodeIdx.set(k, nodes.length); nodes.push({ lat: p.lat, lon: p.lon }); }
  return nodeIdx.get(k);
};
const levels = [""], names = [""];
const idxOf = (arr, v) => { let i = arr.indexOf(v); if (i < 0) { i = arr.length; arr.push(v); } return i; };

const edges = [];
for (const w of net.elements) {
  const t = w.tags || {};
  if (w.type !== "way" || !WALK.test(t.highway || "")) continue;
  if (/^(private|no)$/.test(t.access || "") || t.foot === "no") continue;
  const kind = t.highway === "elevator" ? "lift" : t.highway === "steps" ? (t.conveying ? "escalator" : "stairs") : "flat";
  const lv = idxOf(levels, t.level || ""), nm = idxOf(names, t.name || "");
  const g = w.geometry;
  for (let i = 0; i < g.length - 1; i++) {
    const a = nid(g[i]), b = nid(g[i + 1]);
    if (a !== b) edges.push([a, b, kind, lv, nm, +meters(g[i], g[i + 1]).toFixed(1)]);
  }
}
const liftNodes = new Set();
for (const n of net.elements) {
  if (n.type === "node" && n.tags?.highway === "elevator" && nodeIdx.has(key(n))) liftNodes.add(nodeIdx.get(key(n)));
}

// zostaw tylko największą spójną składową (dworzec + okolica)
const adj = nodes.map(() => []);
edges.forEach(([a, b]) => { adj[a].push(b); adj[b].push(a); });
const comp = new Array(nodes.length).fill(-1);
let best = -1, bestSize = 0;
for (let s = 0, c = 0; s < nodes.length; s++) {
  if (comp[s] >= 0) continue;
  let size = 0; const st = [s]; comp[s] = c;
  while (st.length) { const u = st.pop(); size++; for (const v of adj[u]) if (comp[v] < 0) { comp[v] = c; st.push(v); } }
  if (size > bestSize) { bestSize = size; best = c; }
  c++;
}
const remap = new Map(), outNodes = [];
nodes.forEach((n, i) => { if (comp[i] === best) { remap.set(i, outNodes.length / 2); outNodes.push(+n.lat.toFixed(7), +n.lon.toFixed(7)); } });
const outEdges = edges.filter(([a]) => comp[a] === best).map(([a, b, k, lv, nm, len]) => [remap.get(a), remap.get(b), k, lv, nm, len]);
const outLifts = [...liftNodes].filter((i) => comp[i] === best).map((i) => remap.get(i));

/* ---------- perony ---------- */
function ring(ways) {
  // łączy kawałki obrysu w jeden pierścień
  const segs = ways.map((w) => w.map((p) => [+p.lat.toFixed(7), +p.lon.toFixed(7)]));
  const out = segs.shift();
  const same = (p, q) => Math.abs(p[0] - q[0]) < 1e-7 && Math.abs(p[1] - q[1]) < 1e-7;
  while (segs.length) {
    const end = out[out.length - 1];
    const i = segs.findIndex((s) => same(s[0], end) || same(s[s.length - 1], end));
    if (i < 0) break;
    let s = segs.splice(i, 1)[0];
    if (!same(s[0], end)) s = s.reverse();
    out.push(...s.slice(1));
  }
  return out;
}
const edgeById = new Map(edgesRaw.elements.filter((e) => e.tags?.railway === "platform_edge").map((e) => [e.id, e]));
const platforms = rels.elements.map((r) => {
  const outer = r.members.filter((m) => m.role === "outer");
  const trackEdges = outer.filter((m) => edgeById.has(m.ref)).map((m) => {
    const e = edgeById.get(m.ref);
    return { track: +e.tags.ref, line: e.geometry.map((p) => [+p.lat.toFixed(7), +p.lon.toFixed(7)]) };
  });
  return {
    n: +r.tags.local_ref,
    tracks: r.tags.ref.split(";").map(Number).sort((a, b) => a - b),
    polygon: ring(outer.map((m) => m.geometry)),
    edges: trackEdges,
  };
}).sort((a, b) => a.n - b.n);

/* ---------- budynek i galerie ---------- */
const shape = (id) => geo.elements.find((e) => e.id === id).geometry.map((p) => [+p.lat.toFixed(7), +p.lon.toFixed(7)]);
const hall = shape(367491792);
const galleries = geo.elements
  .filter((e) => e.tags?.indoor === "corridor" && /^Galeria/.test(e.tags.name || ""))
  .map((e) => ({ name: e.tags.name, polygon: e.geometry.map((p) => [+p.lat.toFixed(7), +p.lon.toFixed(7)]) }));

const out = {
  attribution: "Dane mapy © współtwórcy OpenStreetMap (ODbL)",
  levels, names,
  nodes: outNodes, edges: outEdges, lifts: outLifts,
  platforms, hall, galleries,
};
const target = path.join(__dirname, "..", "..", "src", "lib", "station", "warszawa-centralna.json");
fs.writeFileSync(target, JSON.stringify(out));
console.log(`węzły: ${outNodes.length / 2} (z ${nodes.length}), odcinki: ${outEdges.length}, windy: ${outLifts.length}, perony: ${platforms.map((p) => `${p.n}[tory ${p.tracks}] pkt ${p.polygon.length}`).join(", ")}`);
console.log("poziomy:", levels.join(" | "));
console.log("rozmiar:", (fs.statSync(target).size / 1024).toFixed(0), "KB");
