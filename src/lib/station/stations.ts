// @ts-nocheck — dane dworców przeniesione z TripHelper (czysty JS).
// Dworce: węzły (miejsca) i krawędzie (odcinki drogi).
// Typy krawędzi: flat (płasko), tunnel (przejście), stairs (schody), escalator (schody ruchome), lift (winda).
// Czas odcinka: edge.secs, a jeśli brak – odległość na planie / station.pxPerSec.
// Węzeł z polem `via` kończy odcinek przejścia: „Idź <station.tunnelName> <via>”.

function makeBuilder() {
  const nodes = {}, edges = [];
  const e = (a, b, type, fwd, back, extra = {}) => edges.push({ a, b, type, fwd, back, ...extra });
  return { nodes, edges, e };
}

/* =========================================================
   1) Dworzec przykładowy (fikcyjny)
   ========================================================= */
function buildDemoStation() {
  const { nodes, edges, e } = makeBuilder();
  const platforms = [
    { n: 1, y: 120, tracks: [{ no: 1, y: 142 }] },
    { n: 2, y: 202, tracks: [{ no: 2, y: 180 }, { no: 3, y: 224 }] },
    { n: 3, y: 284, tracks: [{ no: 4, y: 262 }, { no: 5, y: 306 }] },
    { n: 4, y: 366, tracks: [{ no: 6, y: 344 }, { no: 7, y: 388 }] },
  ];
  const sectors = { A: 50, B: 130, C: 210, D: 300 };
  const TX = 270;

  Object.assign(nodes, {
    E_main: { x: 180, y: 12 }, E_tram: { x: 14, y: 60 }, E_park: { x: 346, y: 60 },
    H: { x: 180, y: 60 },
    T0: { x: TX, y: 100, via: "w stronę hali głównej" },
    TS: { x: TX, y: 430, via: "do końca, w stronę wyjścia południowego" },
    E_south: { x: TX, y: 466 },
  });

  e("E_main", "H", "flat", "Wejdź wejściem głównym do hali dworca.", "Wyjdź wejściem głównym na ulicę.");
  e("E_tram", "H", "flat", "Z przystanku tramwajowego wejdź bocznym (zachodnim) wejściem do hali głównej.", "Wyjdź zachodnim wejściem do przystanku tramwajowego.");
  e("E_park", "H", "flat", "Z parkingu wejdź wschodnim wejściem do hali głównej.", "Wyjdź wschodnim wejściem na parking.");
  e("H", "T0", "stairs", "Zejdź schodami (obok są schody ruchome) do przejścia podziemnego – kieruj się znakiem „Perony 2–4”.", "Wejdź schodami do hali głównej.");
  e("H", "T0", "lift", "Zjedź windą (prawa strona hali, za kasami) do przejścia podziemnego.", "Wjedź windą do hali głównej.");
  e("TS", "E_south", "stairs", "Wyjdź schodami na dworzec autobusowy (wyjście południowe).", "Z dworca autobusowego zejdź schodami do przejścia podziemnego.");
  e("TS", "E_south", "lift", "Wjedź windą na dworzec autobusowy (wyjście południowe).", "Z dworca autobusowego zjedź windą do przejścia podziemnego.");

  nodes.P1a = { x: 180, y: 120 };
  e("H", "P1a", "flat", "Przejdź przez drzwi na końcu hali prosto na peron 1 (bez schodów).", "Przejdź przez drzwi do hali głównej.");

  let prevT = "T0";
  for (const p of platforms) {
    if (p.n > 1) {
      const T = "T" + p.n;
      nodes[T] = { x: TX, y: p.y, via: `do wyjścia oznaczonego „Peron ${p.n}”` };
      e(prevT, T, "tunnel");
      nodes[`P${p.n}a`] = { x: TX - 38, y: p.y };
      nodes[`P${p.n}b`] = { x: TX + 38, y: p.y };
      e(T, `P${p.n}a`, "stairs", `Wejdź schodami na peron ${p.n}.`, "Zejdź schodami do przejścia podziemnego.");
      e(T, `P${p.n}b`, "lift", `Wjedź windą na peron ${p.n}.`, "Zjedź windą do przejścia podziemnego.");
      e(`P${p.n}a`, `P${p.n}b`, "flat", null, null, { quiet: true });
      prevT = T;
    }
    for (const [s, x] of Object.entries(sectors)) {
      nodes[`S${p.n}${s}`] = { x, y: p.y };
      const from = p.n === 1 ? "P1a" : x < TX ? `P${p.n}a` : `P${p.n}b`;
      e(from, `S${p.n}${s}`, "flat", `Idź wzdłuż peronu do sektora ${s} (litery wiszą na tablicach nad peronem).`, "Idź wzdłuż peronu do zejścia.");
    }
  }
  e(prevT, "TS", "tunnel");

  const decor = `
    <rect x="40" y="24" width="280" height="76" rx="8" class="bld"/><text x="110" y="52" class="lbl">HALA GŁÓWNA</text><text x="110" y="66" class="sub">kasy · poczekalnia</text>
    <rect x="${TX - 14}" y="100" width="28" height="330" rx="6" class="tunnel"/>
    <text transform="translate(${TX + 4} 420) rotate(-90)" class="sub">przejście podziemne</text>
    <rect x="150" y="452" width="160" height="24" rx="6" class="bld"/><text x="160" y="468" class="sub">dworzec autobusowy</text>
    <text x="2" y="96" class="sub">🚋 tramwaj</text><text x="304" y="96" class="sub">🅿️ parking</text>`;

  return {
    id: "demo", name: "Dworzec przykładowy (demo)", city: "fikcyjny",
    real: false, width: 360, height: 480, pxPerSec: 2,
    tunnelName: "przejściem podziemnym",
    platforms, sectors, sectorWord: "litery", nodes, edges, decor,
    departures: demoDepartures,
    starts: [
      { id: "E_main", label: "Wejście główne (od ulicy)" },
      { id: "E_tram", label: "Przystanek tramwajowy" },
      { id: "E_park", label: "Parking" },
      { id: "E_south", label: "Dworzec autobusowy" },
      { id: "H", label: "Jestem w hali głównej" },
      ...platforms.map((p) => ({ id: `P${p.n}a`, label: `Wysiadłem/am na peronie ${p.n}` })),
    ],
    info: ["To fikcyjny dworzec do wypróbowania aplikacji. Rozkład jazdy też jest wymyślony."],
  };
}

/* =========================================================
   2) Warszawa Centralna – prawdziwa mapa i trasy z OpenStreetMap
   Sieć chodników, schodów, wind, perony i tory: stations/warszawa-centralna-osm.js
   (generowane przez tools/build-centralna.js, dane © współtwórcy OpenStreetMap, ODbL).
   ========================================================= */
function buildWarszawaCentralna(osm) {
  return {
    id: "waw-centralna", name: "Warszawa Centralna", city: "Warszawa",
    real: true, kind: "osm", osm,
    center: [52.22875, 21.0031],
    platforms: osm.platforms.map((p) => ({ n: p.n, tracks: p.tracks.map((no) => ({ no })) })),
    tracksKnown: true,
    sectors: { 1: 1, 2: 2, 3: 3, 4: 4 }, sectorWord: "cyfry 1–4",
    departures: null,
    departuresLinks: [
      { label: "Portal Pasażera (PKP PLK) – odjazdy na żywo", url: "https://portalpasazera.pl/" },
      { label: "KOLEO – odjazdy z Warszawy Centralnej", url: "https://koleo.pl/dworzec-pkp/warszawa-centralna/odjazdy" },
    ],
    starts: [
      { id: "gps", label: "📍 Moja lokalizacja (GPS)", gps: true },
      { id: "south", label: "Wejście od Al. Jerozolimskich (południe)", lat: 52.2285641, lon: 21.0031652, levels: ["0"] },
      { id: "north", label: "Wejście od Złotych Tarasów (północ)", lat: 52.2290728, lon: 21.0031866, levels: ["0"] },
      { id: "west", label: "Wejście od al. Jana Pawła II (zachód)", lat: 52.2286681, lon: 21.0024349, levels: ["0"] },
      { id: "east", label: "Wejście od ul. Emilii Plater (wschód)", lat: 52.228919, lon: 21.0040333, levels: ["0"] },
      { id: "tram10", label: "🚋 Tramwaj: Dworzec Centralny 09/10 (al. Jana Pawła II)", lat: 52.2286963, lon: 21.0014669 },
      { id: "tram07", label: "🚋 Tramwaj: Dworzec Centralny 07/08 (Al. Jerozolimskie)", lat: 52.227965, lon: 21.00327 },
      { id: "bus", label: "🚌 Autobusy przy Złotych Tarasach", lat: 52.22919, lon: 21.00313 },
      { id: "kasy", label: "Kasy PKP Intercity (hala główna)", lat: 52.2287713, lon: 21.0035126, levels: ["0"] },
      { id: "cok", label: "Centrum Obsługi Klienta PKP Intercity", lat: 52.2288123, lon: 21.0024723, levels: ["0"] },
      ...osm.platforms.map((p) => ({ id: "p" + p.n, label: `Wysiadłem/am na peronie ${p.n}`, platform: p.n })),
    ],
    info: [
      "Trasa na mapie biegnie po prawdziwych korytarzach, schodach i windach z OpenStreetMap. Kolory linii oznaczają poziom: <b style='color:#1a73e8'>niebieski</b> to ulica i hala (0), <b style='color:#9334e6'>fioletowy</b> to galerie ze sklepami (-1), <b style='color:#e8710a'>pomarańczowy</b> to perony (-2).",
      "Tory przy peronach (wg OpenStreetMap): <b>peron 1 – tory 5 i 7</b>, <b>peron 2 – tory 1 i 3</b>, <b>peron 3 – tory 2 i 4</b>, <b>peron 4 – tory 6 i 8</b>.",
      "Perony 1 i 2 obsługują pociągi jadące na wschód (tory nieparzyste), a perony 3 i 4 jadące na zachód (tory parzyste).",
      "Na środku każdego peronu wisi tablica składu. Pokazuje, w którym sektorze (1–4) zatrzyma się Twój wagon.",
      "Nie ma bramek biletowych. Przechowalnia bagażu jest na poziomie galerii (-1).",
      "Pod ziemią GPS często nie działa. Wtedy wybierz swoje miejsce z listy.",
    ],
    sources: [
      "https://www.openstreetmap.org/relation/19590955",
      "https://www.seat61.com/stations/warsaw-centralna.htm",
      "https://pl.wikipedia.org/wiki/Warszawa_Centralna",
    ],
  };
}

/** Lista dworców. `osm` = dane Warszawy Centralnej (warszawa-centralna.json, ładowane na żądanie). */
export function buildStations(osm) {
  return [buildWarszawaCentralna(osm), buildDemoStation()];
}

/* ---------- Przykładowy rozkład (tylko dla dworca demo) ---------- */
const DEMO_TIMETABLE = [
  { m: 3, cat: "R", no: "10412", to: "Skierniewice", via: "Grodzisk", peron: 1, tor: 1 },
  { m: 8, cat: "IC", no: "3510", to: "Kraków Główny", via: "Kielce", peron: 2, tor: 3 },
  { m: 14, cat: "TLK", no: "18170", to: "Gdynia Główna", via: "Iława, Gdańsk", peron: 4, tor: 7 },
  { m: 19, cat: "R", no: "91225", to: "Łuków", via: "Mińsk Maz., Siedlce", peron: 3, tor: 4 },
  { m: 23, cat: "EIP", no: "5300", to: "Gdańsk Główny", via: "Malbork", peron: 2, tor: 2 },
  { m: 31, cat: "IC", no: "1622", to: "Wrocław Główny", via: "Łódź, Kalisz", peron: 3, tor: 5 },
  { m: 37, cat: "R", no: "60301", to: "Radom", via: "Warka", peron: 4, tor: 6 },
  { m: 42, cat: "IC", no: "8102", to: "Poznań Główny", via: "Kutno, Konin", peron: 2, tor: 3 },
  { m: 48, cat: "R", no: "10418", to: "Łowicz", via: "Sochaczew", peron: 1, tor: 1 },
  { m: 54, cat: "TLK", no: "83104", to: "Zakopane", via: "Kraków", peron: 3, tor: 4 },
];

function demoDepartures(now = new Date(), count = 8) {
  const out = [];
  const base = new Date(now);
  base.setMinutes(0, 0, 0);
  for (let h = 0; out.length < count && h < 4; h++) {
    for (const t of DEMO_TIMETABLE) {
      const time = new Date(base.getTime() + h * 3600e3 + t.m * 60e3);
      const seed = (time.getHours() * 31 + t.m * 7) % 23;
      const delay = seed > 18 ? (seed - 16) * 5 : 0;
      const real = new Date(time.getTime() + delay * 60e3);
      if (real > now) out.push({ ...t, time, delay, real, key: `${t.no}-${time.getHours()}` });
      if (out.length >= count) break;
    }
  }
  return out;
}
