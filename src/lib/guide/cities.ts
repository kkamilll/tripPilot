/**
 * Komunikacja miejska w popularnych miastach: operator, aplikacje, bilety, dojazd z lotniska, pułapki.
 * Celowo bez dokładnych cen (zmieniają się) — od tego jest link do przewoźnika i aktualne wyszukiwanie.
 */
import type { AppInfo } from "@/lib/guide/countries";
import { distanceKm } from "@/lib/util";

export interface CityTransit {
  name: string;
  /** Inne nazwy (lokalne, angielskie) do dopasowania celu podróży. */
  aliases: string[];
  lat: number;
  lng: number;
  operator: string;
  website?: string;
  apps: AppInfo[];
  tickets: string[];
  airport?: string;
  watchOut: string[];
}

export const CITY_TRANSIT: CityTransit[] = [
  {
    name: "Rzym", aliases: ["roma", "rome"], lat: 41.9028, lng: 12.4964,
    operator: "ATAC (metro A/B/C, autobusy, tramwaje)", website: "https://www.atac.roma.it",
    apps: [{ name: "Tap&Go (karta zbliżeniowa)", what: "płacisz kartą/telefonem przy bramkach metra i w kasownikach — najprościej" }, { name: "MooneyGo / myCicero", what: "bilety ATAC w telefonie" }, { name: "FREENOW / itTaxi", what: "taksówki" }],
    tickets: ["Bilet BIT ważny 100 minut (jeden przejazd metrem); bilety 24/48/72 h i tygodniowy.", "Bilet papierowy skasuj w autobusie/tramwaju przy wejściu.", "Roma Pass łączy komunikację i wstęp do muzeów."],
    airport: "Fiumicino: pociąg Leonardo Express do Termini (ok. 32 min) albo tańszy regionalny FL1; autobusy (Terravision, SIT). Ciampino: autobus do Termini lub autobus + metro A. Taxi z lotniska do centrum ma stałą cenę — sprawdź ją na tablicy.",
    watchOut: ["Autobus 64 (Termini–Watykan) i 40 — słynne z kieszonkowców.", "Metro A w godzinach szczytu, okolice Termini nocą.", "Sieć metra jest mała — do centrum historycznego dojdziesz pieszo."],
  },
  {
    name: "Mediolan", aliases: ["milano", "milan"], lat: 45.4642, lng: 9.19,
    operator: "ATM (metro M1–M5, tramwaje, autobusy)", website: "https://www.atm.it",
    apps: [{ name: "ATM Milano", what: "bilety i rozkłady" }, { name: "Karta zbliżeniowa", what: "płatność przy bramkach metra (limit dzienny)" }],
    tickets: ["Bilet 90 minut; bilety 24 h / 3 dni.", "Przy wyjściu z metra też trzeba odbić bilet/kartę."],
    airport: "Malpensa: Malpensa Express do Cadorny/Centrale (ok. 50 min) lub autobusy. Linate: metro M4 do centrum. Bergamo (Orio al Serio): autobusy do Milano Centrale (ok. 1 h).",
    watchOut: ["Sprzedawcy bransoletek na Piazza del Duomo.", "Kieszonkowcy w M1/M3 przy Duomo i Centrale."],
  },
  {
    name: "Florencja", aliases: ["firenze", "florence"], lat: 43.7696, lng: 11.2558,
    operator: "Autolinee Toscane (autobusy), Gest (tramwaj T1/T2)", website: "https://www.at-bus.it",
    apps: [{ name: "at bus", what: "bilety autobusowe" }],
    tickets: ["Centrum zwiedza się pieszo.", "Bilet na tramwaj/autobus 90 min; skasuj przy wejściu."],
    airport: "Lotnisko Peretola: tramwaj T2 do Santa Maria Novella (ok. 20 min). Piza: pociąg do Firenze SMN (ok. 1 h).",
    watchOut: ["ZTL — nie wjeżdżaj autem do centrum (mandaty z kamer).", "Mandaty za jedzenie na schodach kościołów w centrum."],
  },
  {
    name: "Wenecja", aliases: ["venezia", "venice"], lat: 45.4408, lng: 12.3155,
    operator: "ACTV (tramwaje wodne vaporetto, autobusy na Lido i lądzie)", website: "https://actv.avmspa.it",
    apps: [{ name: "AVM Venezia Official App", what: "bilety ACTV w telefonie" }],
    tickets: ["Pojedynczy bilet na vaporetto jest drogi — przy kilku przejazdach weź bilet 1–7 dni.", "Przed wejściem na przystań odbij bilet przy czytniku."],
    airport: "Marco Polo: autobus do Piazzale Roma lub tramwaj wodny Alilaguna. Treviso: autobus do Piazzale Roma.",
    watchOut: [
      "W wybrane dni (wiosna–lato) jednodniowi turyści płacą opłatę za wstęp do miasta — sprawdź kalendarz przed przyjazdem.",
      "Zakaz kąpieli w kanałach, siadania na mostach i jedzenia na schodach — wysokie mandaty.",
      "Gondole: cena oficjalna za kurs, ustal przed wejściem.",
    ],
  },
  {
    name: "Neapol", aliases: ["napoli", "naples"], lat: 40.8518, lng: 14.2681,
    operator: "ANM (metro linia 1, autobusy, funikulary), EAV (Circumvesuviana do Pompejów i Sorrento)",
    apps: [{ name: "UnicoCampania", what: "bilety regionalne" }],
    tickets: ["Bilet integrowany na miasto; osobne bilety na Circumvesuvianę."],
    airport: "Capodichino: autobus Alibus do dworca i portu.",
    watchOut: ["Kieszonkowcy i wyrywanie telefonów przy dworcu Garibaldi i w Circumvesuvianie.", "Na ulicy trzymaj telefon pewnie — skutery."],
  },
  {
    name: "Barcelona", aliases: ["barcelona"], lat: 41.3874, lng: 2.1686,
    operator: "TMB (metro, autobusy), FGC, Rodalies (kolej podmiejska)", website: "https://www.tmb.cat",
    apps: [{ name: "TMB App", what: "rozkłady, planer" }, { name: "Cabify / Uber / FREENOW", what: "przejazdy" }],
    tickets: ["T-casual: 10 przejazdów w strefie 1 — zwykle najlepsza opcja.", "Hola Barcelona: nielimitowane przejazdy na 2–5 dni (z lotniskiem).", "Bilet obowiązuje przesiadki do 75 min."],
    airport: "El Prat: metro L9 Sud (wymaga biletu lotniskowego, T-casual nie działa), Aerobús do Pl. Catalunya, pociąg R2 Nord z T2.",
    watchOut: ["Kieszonkowcy: La Rambla, Sagrada Família, metro L3 i L1, plaże (nie zostawiaj rzeczy).", "Kradzieże telefonów z ogródków restauracyjnych — nie kładź telefonu na stole."],
  },
  {
    name: "Madryt", aliases: ["madrid"], lat: 40.4168, lng: -3.7038,
    operator: "Metro de Madrid, EMT (autobusy), Cercanías Renfe", website: "https://www.metromadrid.es",
    apps: [{ name: "Metro de Madrid / EMT Madrid", what: "rozkłady" }, { name: "Cabify / Uber / FREENOW", what: "przejazdy" }],
    tickets: ["Karta Multi (doładowujesz 10 przejazdów).", "Bilet turystyczny 1–7 dni."],
    airport: "Barajas: metro linia 8 (dopłata lotniskowa), autobus Exprés Aeropuerto 24h do Atochy, Cercanías z T4.",
    watchOut: ["Kieszonkowcy na Puerta del Sol, Gran Vía i w metrze linii 1."],
  },
  {
    name: "Lizbona", aliases: ["lisboa", "lisbon"], lat: 38.7223, lng: -9.1393,
    operator: "Metropolitano de Lisboa, Carris (tramwaje, autobusy, windy), CP (pociągi do Sintry i Cascais)", website: "https://www.metrolisboa.pt",
    apps: [{ name: "Carris / Navegante", what: "rozkłady i bilety" }, { name: "Bolt / Uber", what: "tanie przejazdy" }],
    tickets: ["Karta Navegante occasional (wielokrotnego użytku): doładuj 24 h albo „zapping” (saldo).", "Bilet kupiony u kierowcy/motorniczego jest dużo droższy."],
    airport: "Lotnisko Humberto Delgado: metro czerwonej linii do centrum (ok. 20 min) lub Bolt/Uber.",
    watchOut: ["Tramwaj 28 — zatłoczony i ulubiony przez kieszonkowców; jedź rano.", "Uliczni sprzedawcy „narkotyków” w Baixa.", "Strome i śliskie chodniki."],
  },
  {
    name: "Porto", aliases: ["porto", "oporto"], lat: 41.1579, lng: -8.6291,
    operator: "Metro do Porto, STCP (autobusy), tramwaje historyczne", website: "https://www.metrodoporto.pt",
    apps: [{ name: "Anda", what: "płatność za metro telefonem" }],
    tickets: ["Karta Andante (strefowa) — skasuj przed każdym przejazdem."],
    airport: "Lotnisko: metro linii E (fioletowa) do centrum (ok. 30 min).",
    watchOut: ["Strome ulice — wygodne buty."],
  },
  {
    name: "Paryż", aliases: ["paris"], lat: 48.8566, lng: 2.3522,
    operator: "RATP / Île-de-France Mobilités (metro, RER, autobusy, tramwaje)", website: "https://www.iledefrance-mobilites.fr",
    apps: [{ name: "Bonjour RATP", what: "bilety w telefonie i planer" }, { name: "IDF Mobilités", what: "bilety i karta Navigo Easy w telefonie" }, { name: "G7 / Uber / Bolt", what: "taxi i przejazdy" }],
    tickets: ["Bilety ładujesz na kartę Navigo Easy lub w telefonie (papierowe są wycofywane).", "Paris Visite / Navigo tygodniowy (pon–nd) przy dłuższym pobycie.", "Bilet zachowaj do wyjścia — kontrole w metrze."],
    airport: "CDG: RER B do centrum lub Roissybus. Orly: metro linii 14 do centrum. Beauvais: autobus shuttle do Porte Maillot (ok. 1,5 h).",
    watchOut: ["Kieszonkowcy w linii 1 i 4 metra, RER B, przy Luwrze i wieży Eiffla.", "Fałszywe petycje i bransoletki (Sacré-Cœur).", "Nielegalne taksówki w halach przylotów."],
  },
  {
    name: "Londyn", aliases: ["london"], lat: 51.5072, lng: -0.1276,
    operator: "Transport for London (metro „Tube”, Elizabeth line, autobusy, Overground, DLR)", website: "https://tfl.gov.uk",
    apps: [{ name: "Karta zbliżeniowa / telefon", what: "płacisz przy bramkach — dzienny i tygodniowy limit naliczany automatycznie" }, { name: "TfL Go / Citymapper", what: "planer i stan linii" }],
    tickets: ["Używaj tej samej karty/telefonu do wszystkich przejazdów — działa limit dzienny (capping).", "Odbijaj się przy wejściu i wyjściu z metra.", "Autobusy nie przyjmują gotówki."],
    airport: "Heathrow: Elizabeth line lub Piccadilly line (taniej) albo Heathrow Express. Gatwick: pociąg Southern/Thameslink/Gatwick Express. Stansted: Stansted Express lub autokary. Luton: autobus DART + pociąg.",
    watchOut: ["Ruch lewostronny — patrz w prawo.", "Na schodach ruchomych stań po prawej.", "Kradzieże telefonów z ręki przez rowerzystów — nie trzymaj telefonu przy krawężniku."],
  },
  {
    name: "Dublin", aliases: ["dublin"], lat: 53.3498, lng: -6.2603,
    operator: "Dublin Bus, Luas (tramwaj), DART (kolej)", website: "https://www.transportforireland.ie",
    apps: [{ name: "TFI Live", what: "rozkłady na żywo" }, { name: "Leap Card", what: "karta tańsza niż bilety jednorazowe" }, { name: "FREENOW", what: "taxi" }],
    tickets: ["Karta Leap Visitor 1–7 dni.", "W autobusach nie wydają reszty."],
    airport: "Autobusy Dublin Express/Aircoach i Dublin Bus do centrum.",
    watchOut: ["Ruch lewostronny."],
  },
  {
    name: "Berlin", aliases: ["berlin"], lat: 52.52, lng: 13.405,
    operator: "BVG (U-Bahn, tramwaje, autobusy) i S-Bahn", website: "https://www.bvg.de",
    apps: [{ name: "BVG Tickets / Jelbi", what: "bilety w telefonie" }, { name: "DB Navigator", what: "S-Bahn i pociągi" }],
    tickets: ["Strefy A, B, C — lotnisko BER jest w strefie C.", "Bilet papierowy skasuj przed jazdą.", "Bilet 24 h, 7 dni, Berlin WelcomeCard."],
    airport: "BER: FEX (Airport Express), S9, S45 lub RE do centrum — potrzebny bilet ABC.",
    watchOut: ["Kontrole w cywilu, mandat ok. 60 €.", "Nie chodź po ścieżkach rowerowych."],
  },
  {
    name: "Monachium", aliases: ["münchen", "munich", "muenchen"], lat: 48.1351, lng: 11.582,
    operator: "MVG (U-Bahn, tramwaje, autobusy), S-Bahn", website: "https://www.mvg.de",
    apps: [{ name: "MVGO", what: "bilety i rozkłady" }],
    tickets: ["Strefy M, 1–6; bilet dzienny.", "Skasuj bilet papierowy."],
    airport: "Lotnisko: S1 lub S8 do centrum (ok. 40 min).",
    watchOut: [],
  },
  {
    name: "Wiedeń", aliases: ["wien", "vienna"], lat: 48.2082, lng: 16.3738,
    operator: "Wiener Linien (metro U1–U6, tramwaje, autobusy)", website: "https://www.wienerlinien.at",
    apps: [{ name: "WienMobil", what: "bilety, planer, rowery i hulajnogi" }],
    tickets: ["Bilety 24/48/72 h i tygodniowy (pon–pon).", "Papierowe bilety skasuj przed jazdą — bramek nie ma, kontrole są."],
    airport: "Lotnisko Schwechat: S-Bahn S7 (tańszy) lub City Airport Train.",
    watchOut: ["Kieszonkowcy przy Stephansplatz i na Westbahnhof."],
  },
  {
    name: "Praga", aliases: ["praha", "prague"], lat: 50.0755, lng: 14.4378,
    operator: "DPP (metro A/B/C, tramwaje, autobusy) w systemie PID", website: "https://pid.cz",
    apps: [{ name: "PID Lítačka", what: "oficjalne bilety w telefonie" }, { name: "Bolt / Uber / Liftago", what: "przejazdy" }],
    tickets: ["Bilety 30 i 90 min, 24 h, 72 h.", "Papierowy bilet skasuj przy wejściu do metra/pojazdu.", "Kartą zbliżeniową zapłacisz w tramwajach i autobusach."],
    airport: "Lotnisko Václava Havla: autobus 59 do metra Nádraží Veleslavín (linia A), 100 do Zličína (B) albo Airport Express do dworca głównego.",
    watchOut: ["Kantory z „0% prowizji” — sprawdź kwotę przed wymianą.", "Taksówki z ulicy na Starym Mieście.", "Kieszonkowcy w tramwaju 22 i na Moście Karola."],
  },
  {
    name: "Budapeszt", aliases: ["budapest"], lat: 47.4979, lng: 19.0402,
    operator: "BKK (metro M1–M4, tramwaje, autobusy, statki)", website: "https://bkk.hu",
    apps: [{ name: "BudapestGO", what: "planer i bilety BKK" }, { name: "Bolt / Főtaxi", what: "przejazdy" }],
    tickets: ["Bilet jednorazowy nie obejmuje przesiadki (poza transferowym).", "Bilety 24 h/72 h/tygodniowe — wygodne przy zwiedzaniu.", "Skasuj bilet przy wejściu do pojazdu/metra."],
    airport: "Lotnisko: autobus 100E do centrum (wymaga osobnego biletu) lub 200E + metro M3.",
    watchOut: ["Lokale z naganiaczami i „zaproszeniami” — sprawdzaj ceny.", "Kantory na lotnisku mają zły kurs."],
  },
  {
    name: "Amsterdam", aliases: ["amsterdam"], lat: 52.3676, lng: 4.9041,
    operator: "GVB (metro, tramwaje, autobusy, promy przez IJ) i NS (pociągi)", website: "https://www.gvb.nl",
    apps: [{ name: "GVB", what: "bilety i rozkłady" }, { name: "NS", what: "pociągi" }, { name: "9292", what: "planer" }],
    tickets: ["Karta/telefon zbliżeniowy (OVpay): odbij przy wejściu I wyjściu.", "Bilety GVB 1–7 dni.", "Darmowe promy za Dworcem Centralnym do Noord."],
    airport: "Schiphol: pociąg NS do Amsterdam Centraal (ok. 15 min) lub autobus 397.",
    watchOut: ["Nie stawaj na czerwonych ścieżkach rowerowych.", "Kieszonkowcy na Centraal i w tramwajach do centrum."],
  },
  {
    name: "Bruksela", aliases: ["bruxelles", "brussel", "brussels"], lat: 50.8503, lng: 4.3517,
    operator: "STIB/MIVB (metro, tramwaje, autobusy)", website: "https://www.stib-mivb.be",
    apps: [{ name: "STIB-MIVB", what: "rozkłady i bilety" }],
    tickets: ["Karta zbliżeniowa przy czytnikach w pojazdach i metrze."],
    airport: "Zaventem: pociąg do Brussels Central. Charleroi: autobus do Brussels-Midi (ok. 1 h).",
    watchOut: ["Kieszonkowcy w okolicy Gare du Midi."],
  },
  {
    name: "Kopenhaga", aliases: ["københavn", "copenhagen"], lat: 55.6761, lng: 12.5683,
    operator: "Metro (24/7), autobusy Movia, pociągi S-tog", website: "https://dinoffentligetransport.dk",
    apps: [{ name: "DOT Tickets", what: "bilety" }, { name: "Rejsebillet", what: "płatność za przejazdy" }],
    tickets: ["City Pass na 24–120 h (z lotniskiem)."],
    airport: "Kastrup: metro M2 do centrum (ok. 15 min).",
    watchOut: ["Rowerzyści — nie chodź po ścieżkach rowerowych."],
  },
  {
    name: "Sztokholm", aliases: ["stockholm"], lat: 59.3293, lng: 18.0686,
    operator: "SL (metro, tramwaje, autobusy, promy)", website: "https://sl.se",
    apps: [{ name: "SL", what: "bilety i planer" }],
    tickets: ["Płacisz kartą zbliżeniową przy bramkach (bilet 75 min) lub kupujesz bilet 24 h/72 h/7 dni w aplikacji."],
    airport: "Arlanda: Arlanda Express (szybki, drogi), pociąg SJ/SL lub Flygbussarna.",
    watchOut: [],
  },
  {
    name: "Oslo", aliases: ["oslo"], lat: 59.9139, lng: 10.7522,
    operator: "Ruter (metro T-bane, tramwaje, autobusy, promy)", website: "https://ruter.no",
    apps: [{ name: "Ruter", what: "bilety i planer" }],
    tickets: ["Bilety tylko w aplikacji lub automatach (w pojeździe drożej)."],
    airport: "Gardermoen: pociąg Vy (tańszy) lub Flytoget.",
    watchOut: [],
  },
  {
    name: "Ateny", aliases: ["athens", "athina", "αθήνα"], lat: 37.9838, lng: 23.7275,
    operator: "OASA / STASY (metro 1–3, tramwaj, autobusy, trolejbusy)", website: "https://www.oasa.gr",
    apps: [{ name: "OASA Telematics", what: "przyjazdy autobusów na żywo" }, { name: "FREENOW / Uber", what: "taksówki" }],
    tickets: ["Karta ATH.ENA lub płatność kartą zbliżeniową przy bramkach.", "Bilet 24 h/5 dni; bilet turystyczny 3 dni z lotniskiem."],
    airport: "Lotnisko: metro linii 3 (osobny, droższy bilet lotniskowy) lub autobus X95 na Syntagmę.",
    watchOut: ["Kieszonkowcy w metrze linii 1 (Pireus–Monastiraki–Omonia).", "Okolice Omonii nocą."],
  },
  {
    name: "Stambuł", aliases: ["istanbul", "i̇stanbul"], lat: 41.0082, lng: 28.9784,
    operator: "Metro Istanbul, İETT (autobusy), tramwaj T1, promy Şehir Hatları", website: "https://www.metro.istanbul",
    apps: [{ name: "İstanbulkart", what: "doładowanie karty w telefonie" }, { name: "BiTaksi", what: "taksówki" }, { name: "Uber", what: "żółte taxi przez aplikację" }],
    tickets: ["Karta İstanbulkart na metro, tramwaje, autobusy, promy i Marmaray; jedna karta dla kilku osób.", "Prom przez Bosfor kosztuje tyle co zwykły przejazd — najtańszy rejs."],
    airport: "Lotnisko IST: metro M11 do Gayrettepe/Kağıthane lub autobusy Havaist. Sabiha Gökçen: metro M4 lub autobusy Havabus.",
    watchOut: ["Pucybut z „upuszczoną” szczotką.", "Taksówki bez licznika — wołaj przez BiTaksi.", "Zaproszenia do barów w Beyoğlu/Taksim."],
  },
  {
    name: "Tokio", aliases: ["tokyo", "東京"], lat: 35.6762, lng: 139.6503,
    operator: "JR East (linia Yamanote), Tokyo Metro, Toei", website: "https://www.tokyometro.jp",
    apps: [{ name: "Suica / PASMO (też w Apple Wallet)", what: "jedna karta na wszystko, także sklepy" }, { name: "Japan Transit Planner / Google Maps", what: "połączenia z numerem peronu" }, { name: "GO", what: "taksówki" }],
    tickets: ["Welcome Suica dla turystów lub Suica w telefonie.", "Tokyo Subway Ticket 24/48/72 h (tylko Tokyo Metro i Toei, bez JR).", "JR Pass opłaca się tylko przy kilku długich przejazdach shinkansenem."],
    airport: "Narita: Narita Express lub Keisei Skyliner (ok. 40–60 min). Haneda: Keikyu lub monorail (ok. 20–30 min).",
    watchOut: ["Ostatnie pociągi ok. północy, taxi nocą jest drogie.", "Godziny szczytu 7:30–9:30 — tłok.", "Naganiacze w Kabukichō i Roppongi."],
  },
  {
    name: "Kioto", aliases: ["kyoto", "京都"], lat: 35.0116, lng: 135.7681,
    operator: "Kyoto City Bus, metro (2 linie), JR, Keihan, Hankyu", website: "https://www2.city.kyoto.lg.jp/kotsu/",
    apps: [{ name: "Suica/ICOCA", what: "karta IC" }],
    tickets: ["Autobusy są zatłoczone — często szybciej metrem/pociągiem i pieszo."],
    airport: "Kansai (KIX): pociąg Haruka do Kioto (ok. 75 min).",
    watchOut: ["W Gion zakaz fotografowania na prywatnych uliczkach i zaczepiania gejsz — mandaty."],
  },
  {
    name: "Bangkok", aliases: ["bangkok", "krung thep"], lat: 13.7563, lng: 100.5018,
    operator: "BTS SkyTrain, MRT, Airport Rail Link, łodzie Chao Phraya Express",
    apps: [{ name: "Grab / Bolt", what: "przejazdy i tuk-tuki po stałej cenie" }],
    tickets: ["Bilety jednorazowe w automatach; na MRT i części BTS zapłacisz kartą zbliżeniową.", "Łódź Chao Phraya Express to tani sposób na dotarcie do Wielkiego Pałacu."],
    airport: "Suvarnabhumi: Airport Rail Link do Phaya Thai (BTS). Don Mueang: linia SRT Red Line lub autobus A1.",
    watchOut: ["„Pałac dziś zamknięty” — klasyczny przekręt z tuk-tukiem.", "Taksówki bez licznika — Grab/Bolt."],
  },
  {
    name: "Dubaj", aliases: ["dubai"], lat: 25.2048, lng: 55.2708,
    operator: "RTA (metro czerwone/zielone, tramwaj, autobusy, abry)", website: "https://www.rta.ae",
    apps: [{ name: "RTA Dubai / S'hail", what: "planer i karta Nol" }, { name: "Careem / Uber", what: "przejazdy" }],
    tickets: ["Karta Nol (Red lub Silver) — doładowanie w automatach.", "W metrze strefa Gold Class i wagony dla kobiet."],
    airport: "DXB: czerwona linia metra z terminali 1 i 3.",
    watchOut: ["Zakaz jedzenia i picia w metrze (mandat).", "Upał: przejścia między stacjami bywają długie — taxi bywa wygodniejsze."],
  },
  {
    name: "Nowy Jork", aliases: ["new york", "nyc", "new york city"], lat: 40.7128, lng: -74.006,
    operator: "MTA (metro 24/7, autobusy), PATH, LIRR", website: "https://new.mta.info",
    apps: [{ name: "OMNY (zbliżeniowo)", what: "płacisz kartą/telefonem; po 12 przejazdach w tygodniu reszta gratis" }, { name: "Citymapper / Transit", what: "planer" }, { name: "Uber / Lyft", what: "przejazdy" }],
    tickets: ["Używaj tej samej karty — działa tygodniowy limit opłat.", "Pociągi „express” nie stają na każdej stacji — sprawdź oznaczenie."],
    airport: "JFK: AirTrain + metro E/A lub LIRR. Newark: AirTrain + NJ Transit. LaGuardia: autobus Q70 + metro.",
    watchOut: ["Sprzedawcy płyt CD i postaci na Times Square.", "Nielegalne taksówki na lotniskach — tylko oficjalna kolejka do yellow cab."],
  },
  {
    name: "Kraków", aliases: ["krakow", "cracow"], lat: 50.0647, lng: 19.945,
    operator: "MPK Kraków (tramwaje, autobusy)", website: "https://www.mpk.krakow.pl",
    apps: [{ name: "Jakdojade", what: "planer i bilety" }, { name: "Karta zbliżeniowa", what: "płatność w biletomatach w pojazdach" }],
    tickets: ["Bilety czasowe 20/60/90 min i dobowe; skasuj od razu po wejściu."],
    airport: "Balice: pociąg do Kraków Główny (ok. 20 min) lub autobusy 208/300.",
    watchOut: ["Kantory przy Rynku z gorszym kursem."],
  },
  {
    name: "Warszawa", aliases: ["warsaw", "warszawa"], lat: 52.2297, lng: 21.0122,
    operator: "ZTM Warszawa (metro M1/M2, tramwaje, autobusy, SKM)", website: "https://www.wtp.waw.pl",
    apps: [{ name: "Jakdojade / mPay / SkyCash", what: "bilety w telefonie" }],
    tickets: ["Bilety 20/75/90 min, dobowe, 3-dniowe; papierowy skasuj od razu."],
    airport: "Chopin: pociągi SKM S2/S3 lub autobus 175. Modlin: autobus + pociąg KM.",
    watchOut: [],
  },
  {
    name: "Gdańsk", aliases: ["gdansk"], lat: 54.352, lng: 18.6466,
    operator: "ZTM Gdańsk, SKM Trójmiasto", website: "https://ztm.gda.pl",
    apps: [{ name: "Jakdojade", what: "planer i bilety" }],
    tickets: ["Bilety ZTM i osobno SKM (albo bilet metropolitalny)."],
    airport: "Lotnisko: PKM do Gdańska Wrzeszcz lub autobus 210.",
    watchOut: [],
  },
];

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Dopasowanie celu do miasta: najpierw nazwa, potem współrzędne (do 25 km). */
export function findCityTransit(destination: string, at?: { lat: number; lng: number }): CityTransit | undefined {
  const d = norm(destination);
  const byName = CITY_TRANSIT.find((c) => [c.name, ...c.aliases].some((n) => {
    const x = norm(n);
    return d === x || d.startsWith(`${x} `) || d.startsWith(`${x},`) || d.endsWith(` ${x}`);
  }));
  if (byName) return byName;
  if (!at) return undefined;
  return CITY_TRANSIT.map((c) => ({ c, km: distanceKm(c, at) })).filter((x) => x.km < 25).sort((a, b) => a.km - b.km)[0]?.c;
}
