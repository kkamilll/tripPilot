/**
 * Redakcyjna baza praktycznych informacji o krajach (dla podróżujących z Polski).
 * Zawiera rzeczy stabilne: numery alarmowe, gniazdka, napiwki, aplikacje, typowe oszustwa i przepisy.
 * Ceny i szczegóły taryf się zmieniają — UI zawsze odsyła do źródeł i aktualnego wyszukiwania.
 */

export interface AppInfo {
  name: string;
  what: string;
  url?: string;
}

export interface CountryInfo {
  name: string;
  emergency: string;
  /** Typy gniazdek; Polska to C/E. */
  plugs: string;
  /** Czy potrzebna przejściówka z polskiej wtyczki. */
  adapter: boolean;
  tapWater: "tak" | "raczej tak" | "nie";
  tipping: string;
  money: string;
  /** Aplikacje do przejazdów (taxi, ride-hailing) działające w kraju. */
  rideApps: AppInfo[];
  /** Aplikacje do transportu publicznego/kolei w skali kraju. */
  transitApps?: AppInfo[];
  scams: string[];
  rules: string[];
  /** Dla obywateli PL: co potrzeba na wjazd (ogólnie). */
  entry: string;
  /** Czy UE/EOG: działa EKUZ i roaming jak w kraju. */
  eu: boolean;
}

const EU_ENTRY = "Wystarczy dowód osobisty. Weź kartę EKUZ (publiczna opieka zdrowotna) i rozważ dodatkowe ubezpieczenie.";
const BOLT = { name: "Bolt", what: "przejazdy na aplikację, często taniej niż taxi" };
const UBER = { name: "Uber", what: "przejazdy na aplikację" };
const FREENOW = { name: "FREENOW", what: "licencjonowane taksówki przez aplikację" };

export const COUNTRIES: Record<string, CountryInfo> = {
  pl: {
    name: "Polska",
    emergency: "112 (ogólny), 999 (pogotowie), 997 (policja)",
    plugs: "C/E", adapter: false, tapWater: "tak",
    tipping: "Zwyczajowo ok. 10% w restauracji przy dobrej obsłudze.",
    money: "PLN. Karta i BLIK działają praktycznie wszędzie.",
    rideApps: [BOLT, UBER, FREENOW],
    transitApps: [{ name: "Jakdojade", what: "rozkłady i bilety komunikacji miejskiej w większości miast" }, { name: "Koleo", what: "bilety kolejowe wszystkich przewoźników" }],
    scams: ["Nieoznakowane taksówki pod dworcami i lotniskami — zamawiaj przez aplikację."],
    rules: ["Picie alkoholu w miejscach publicznych jest zabronione (mandat).", "Bilet w komunikacji kasuj od razu po wejściu."],
    entry: "—", eu: true,
  },
  it: {
    name: "Włochy",
    emergency: "112",
    plugs: "C/F/L (L — trzy bolce w linii)", adapter: true, tapWater: "tak",
    tipping: "Nieobowiązkowy. Na rachunku bywa „coperto” (opłata za nakrycie, 1–4 €) — to legalne. Napiwek tylko za wyjątkowo dobrą obsługę (zaokrąglenie, 5–10%).",
    money: "EUR. Karta działa prawie wszędzie, w małych barach i na targach przyda się gotówka.",
    rideApps: [FREENOW, { name: "itTaxi", what: "aplikacja włoskich korporacji taxi" }, { name: "Uber", what: "w większości miast tylko Uber Black / Uber Taxi (drożej)" }],
    transitApps: [{ name: "Trenitalia", what: "pociągi państwowe (Frecce, regionalne)" }, { name: "Italo", what: "prywatne szybkie pociągi" }, { name: "MooneyGo / myCicero", what: "bilety komunikacji w wielu miastach" }],
    scams: [
      "„Przyjaciele” wciskający bransoletki lub różę, a potem żądający zapłaty — nie bierz niczego do ręki.",
      "Kieszonkowcy w metrze, zatłoczonych autobusach i przy głównych zabytkach.",
      "Fałszywe zbiórki podpisów („petycje”) — odwracają uwagę od portfela.",
      "Restauracje z naganiaczami i menu bez cen przy głównych atrakcjach — sprawdzaj ceny przed zamówieniem.",
    ],
    rules: [
      "Papierowy bilet trzeba skasować (convalidare) w kasowniku — w pociągach regionalnych i autobusach; za brak skasowania jest mandat.",
      "ZTL — strefy ograniczonego ruchu w centrach miast: wjazd autem bez zezwolenia = mandat przysyłany pocztą (także z wypożyczalni).",
      "W kościołach zakryte ramiona i kolana.",
      "W wielu miastach mandaty za siadanie/jedzenie na schodach zabytków, kąpiel w fontannach (Rzym, Florencja, Wenecja).",
    ],
    entry: EU_ENTRY, eu: true,
  },
  es: {
    name: "Hiszpania",
    emergency: "112",
    plugs: "C/F", adapter: false, tapWater: "tak",
    tipping: "Nieobowiązkowy; zaokrąglenie lub 5–10% przy dobrej obsłudze.",
    money: "EUR. Płatności kartą wszędzie.",
    rideApps: [{ name: "Cabify", what: "popularna hiszpańska aplikacja przejazdów" }, UBER, FREENOW, BOLT],
    transitApps: [{ name: "Renfe", what: "pociągi (AVE, Cercanías)" }, { name: "iryo / Ouigo", what: "tanie szybkie pociągi na głównych trasach" }],
    scams: [
      "Kieszonkowcy — szczególnie w Barcelonie (La Rambla, metro L3, plaże) i Madrycie (Sol, metro).",
      "Trik „ktoś pana pobrudził” — pomocnik czyści ubranie, wspólnik kradnie.",
      "Gra w trzy kubki (trileros) na deptakach — to ustawka.",
    ],
    rules: [
      "Picie alkoholu na ulicy (botellón) jest w wielu miastach zakazane — mandaty.",
      "W Barcelonie i na Balearach mandat za chodzenie w kostiumie kąpielowym lub bez koszulki poza plażą.",
      "Pora posiłków: obiad 14–16, kolacja od 21; kuchnie często zamknięte między 16 a 20.",
    ],
    entry: EU_ENTRY, eu: true,
  },
  pt: {
    name: "Portugalia",
    emergency: "112",
    plugs: "C/F", adapter: false, tapWater: "tak",
    tipping: "Nieobowiązkowy; zaokrąglenie lub do 10%.",
    money: "EUR. Karta działa, w małych tascach przyda się gotówka.",
    rideApps: [BOLT, UBER, FREENOW],
    transitApps: [{ name: "CP – Comboios de Portugal", what: "pociągi" }],
    scams: [
      "„Couvert”: chleb, oliwki i sery postawione bez pytania są płatne — odeślij, jeśli nie chcesz.",
      "Sprzedawcy „haszyszu” w Baixa/Chiado w Lizbonie — to zwykle liść laurowy, a zakup jest nielegalny.",
      "Kieszonkowcy w tramwaju 28 i na Miradouros.",
    ],
    rules: ["Chodniki z kostki (calçada) są śliskie, zwłaszcza po deszczu — dobre buty."],
    entry: EU_ENTRY, eu: true,
  },
  fr: {
    name: "Francja",
    emergency: "112 (także 15 — pogotowie, 17 — policja)",
    plugs: "C/E", adapter: false, tapWater: "tak",
    tipping: "Obsługa jest wliczona (service compris). Zaokrąglenie lub kilka euro za dobrą obsługę.",
    money: "EUR. Karta działa wszędzie.",
    rideApps: [{ name: "G7", what: "największa korporacja taxi w Paryżu" }, UBER, BOLT, FREENOW],
    transitApps: [{ name: "SNCF Connect", what: "pociągi (TGV, TER)" }],
    scams: [
      "Petycja/„głuchoniemi” zbierający podpisy pod wieżą Eiffla i Luwrem — odwrócenie uwagi.",
      "Bransoletka „przyjaźni” na Montmartre (Sacré-Cœur).",
      "„Znaleziony złoty pierścionek” — nie podnoś, nie płać.",
      "Nielegalne taksówki i naganiacze na lotniskach i Gare du Nord — tylko oficjalny postój taxi.",
    ],
    rules: ["Bilet zachowaj do końca podróży — kontrole są częste, mandaty wysokie."],
    entry: EU_ENTRY, eu: true,
  },
  de: {
    name: "Niemcy",
    emergency: "112 (pogotowie/straż), 110 (policja)",
    plugs: "C/F", adapter: false, tapWater: "tak",
    tipping: "5–10%, mówi się kelnerowi kwotę do zapłaty (np. „20 proszę”) zamiast zostawiać na stole.",
    money: "EUR. Wciąż sporo miejsc tylko z gotówką — miej przy sobie trochę euro.",
    rideApps: [FREENOW, UBER, BOLT],
    transitApps: [{ name: "DB Navigator", what: "pociągi i komunikacja w całych Niemczech" }, { name: "Deutschlandticket", what: "miesięczny bilet na całą komunikację regionalną i miejską" }],
    scams: ["Kieszonkowcy na dworcach i w zatłoczonych liniach."],
    rules: [
      "Bilet papierowy trzeba skasować (entwerten) przed jazdą — kontrolerzy w cywilu, mandat ok. 60 €.",
      "Ścieżki rowerowe są często na chodniku (czerwona nawierzchnia) — nie chodź po nich.",
      "Przechodzenie na czerwonym świetle: mandat i zła reakcja ludzi.",
      "W niedziele sklepy są zamknięte (otwarte zwykle na dworcach).",
      "Kaucja za butelki (Pfand) — oddaj w sklepie.",
    ],
    entry: EU_ENTRY, eu: true,
  },
  at: {
    name: "Austria",
    emergency: "112 (133 — policja, 144 — pogotowie)",
    plugs: "C/F", adapter: false, tapWater: "tak",
    tipping: "Ok. 5–10%, podajesz kwotę z napiwkiem przy płaceniu.",
    money: "EUR. Karta zwykle działa, ale w kawiarniach i na targach bywa tylko gotówka.",
    rideApps: [UBER, BOLT, FREENOW],
    transitApps: [{ name: "ÖBB", what: "pociągi i bilety w całej Austrii" }],
    scams: ["Rzadkie; uważaj na kieszonkowców w okolicy Stephansplatz i na dworcach."],
    rules: ["Komunikacja działa na zaufaniu, ale kontrole są częste — bilet papierowy skasuj.", "Autostrady wymagają winiety (także cyfrowej)."],
    entry: EU_ENTRY, eu: true,
  },
  cz: {
    name: "Czechy",
    emergency: "112 (155 — pogotowie, 158 — policja)",
    plugs: "C/E", adapter: false, tapWater: "tak",
    tipping: "Ok. 10% za dobrą obsługę; sprawdź, czy rachunek nie ma już doliczonego „servisu”.",
    money: "CZK (korona). Płacąc kartą zawsze wybieraj walutę CZK, nie przeliczenie na PLN/EUR.",
    rideApps: [BOLT, UBER, { name: "Liftago", what: "czeska aplikacja licencjonowanych taksówek" }],
    transitApps: [{ name: "PID Lítačka", what: "bilety komunikacji w Pradze i okolicy" }, { name: "Můj vlak (ČD)", what: "pociągi České dráhy" }],
    scams: [
      "Kantory w centrum Pragi z „0% prowizji” i fatalnym kursem — sprawdź kwotę do wypłaty przed wymianą.",
      "Bankomaty Euronet z przewalutowaniem — zawsze odrzucaj konwersję (DCC).",
      "Taksówki z ulicy w centrum — zamawiaj przez aplikację.",
    ],
    rules: ["Papierowy bilet trzeba skasować przy pierwszym wejściu — mandaty są wysokie.", "Zero tolerancji dla alkoholu za kierownicą (0,0‰)."],
    entry: EU_ENTRY, eu: true,
  },
  sk: {
    name: "Słowacja",
    emergency: "112",
    plugs: "C/E", adapter: false, tapWater: "tak",
    tipping: "Ok. 5–10%.",
    money: "EUR.",
    rideApps: [BOLT, UBER],
    scams: ["Rzadkie."],
    rules: ["Zero tolerancji dla alkoholu za kierownicą.", "Autostrady: e-winieta."],
    entry: EU_ENTRY, eu: true,
  },
  hu: {
    name: "Węgry",
    emergency: "112",
    plugs: "C/F", adapter: false, tapWater: "tak",
    tipping: "10–15%; sprawdź, czy na rachunku nie ma już „szervízdíj” (opłaty serwisowej).",
    money: "HUF (forint). Płacąc kartą wybieraj walutę HUF. Unikaj kantorów na lotnisku i przy Váci utca.",
    rideApps: [BOLT, { name: "Főtaxi / City Taxi", what: "licencjonowane taksówki w Budapeszcie, stała taryfa" }],
    transitApps: [{ name: "BudapestGO", what: "rozkłady i bilety BKK w Budapeszcie" }, { name: "MÁV", what: "pociągi" }],
    scams: [
      "Bary i kluby z „zaproszeniem” od przypadkowo poznanych osób — rachunek na setki euro.",
      "Kantory z ukrytą prowizją przy deptakach.",
    ],
    rules: ["Bilet trzeba skasować po wejściu do pojazdu/metra (kontrolerzy są przy wejściach do metra).", "Zero tolerancji dla alkoholu za kierownicą."],
    entry: EU_ENTRY, eu: true,
  },
  hr: {
    name: "Chorwacja",
    emergency: "112",
    plugs: "C/F", adapter: false, tapWater: "tak",
    tipping: "Ok. 10% w restauracjach.",
    money: "EUR (od 2023).",
    rideApps: [UBER, BOLT],
    transitApps: [{ name: "Jadrolinija", what: "promy na wyspy" }],
    scams: ["Restauracje w turystycznych miejscach liczą za ryby „na wagę” — zapytaj o cenę przed zamówieniem."],
    rules: ["W Splicie, Hvarze i Dubrowniku mandaty za chodzenie bez koszulki/w stroju kąpielowym po starym mieście.", "Picie alkoholu na ulicy w wielu miastach zabronione."],
    entry: EU_ENTRY, eu: true,
  },
  gr: {
    name: "Grecja",
    emergency: "112",
    plugs: "C/F", adapter: false, tapWater: "raczej tak",
    tipping: "5–10% lub zaokrąglenie.",
    money: "EUR. Na wyspach przyda się gotówka.",
    rideApps: [FREENOW, { name: "Uber", what: "zamawia licencjonowane taksówki" }],
    scams: ["Bar z „przypadkowo poznaną” osobą w Atenach — horrendalny rachunek.", "Taksówki bez taksometru — ustal cenę lub zamów przez aplikację."],
    rules: ["Papieru toaletowego nie wrzuca się do muszli (wąska kanalizacja) — kosz obok.", "Na wyspach woda z kranu często niepitna — sprawdź na miejscu."],
    entry: EU_ENTRY, eu: true,
  },
  nl: {
    name: "Holandia",
    emergency: "112",
    plugs: "C/F", adapter: false, tapWater: "tak",
    tipping: "Nieobowiązkowy; zaokrąglenie lub 5–10%.",
    money: "EUR. Wiele miejsc przyjmuje TYLKO karty (bez gotówki).",
    rideApps: [UBER, BOLT],
    transitApps: [{ name: "NS", what: "pociągi" }, { name: "9292", what: "planer całej komunikacji w kraju" }],
    scams: ["Kieszonkowcy w Amsterdamie przy Dam i na Centraal."],
    rules: [
      "Płacąc kartą zbliżeniową w transporcie (OVpay) musisz się odbić przy wejściu I przy wyjściu — inaczej pobierze maksymalną opłatę.",
      "Ścieżki rowerowe (czerwone) — nie stój i nie chodź po nich.",
      "Picie alkoholu i palenie marihuany na ulicy w centrum Amsterdamu jest zakazane.",
    ],
    entry: EU_ENTRY, eu: true,
  },
  be: {
    name: "Belgia",
    emergency: "112",
    plugs: "C/E", adapter: false, tapWater: "tak",
    tipping: "Wliczony w rachunek; zaokrąglenie mile widziane.",
    money: "EUR.",
    rideApps: [UBER, BOLT],
    transitApps: [{ name: "SNCB/NMBS", what: "pociągi" }],
    scams: ["Kieszonkowcy w Brukseli (Gare du Midi, Grand-Place)."],
    rules: [],
    entry: EU_ENTRY, eu: true,
  },
  dk: {
    name: "Dania",
    emergency: "112",
    plugs: "C/F/K", adapter: false, tapWater: "tak",
    tipping: "Wliczony; nieobowiązkowy.",
    money: "DKK. Prawie wszędzie tylko karty.",
    rideApps: [{ name: "Uber", what: "tylko taksówki" }, { name: "DanTaxi", what: "taksówki" }],
    transitApps: [{ name: "DOT Tickets", what: "bilety komunikacji w Kopenhadze i regionie" }, { name: "Rejseplanen", what: "planer podróży" }],
    scams: [],
    rules: ["Rowerzyści mają pierwszeństwo — uważaj przy przechodzeniu przez ścieżki."],
    entry: EU_ENTRY, eu: true,
  },
  se: {
    name: "Szwecja",
    emergency: "112",
    plugs: "C/F", adapter: false, tapWater: "tak",
    tipping: "Nieobowiązkowy; zaokrąglenie.",
    money: "SEK. Gotówka praktycznie nieużywana — płać kartą/telefonem.",
    rideApps: [UBER, BOLT],
    transitApps: [{ name: "SL", what: "komunikacja w Sztokholmie" }, { name: "SJ", what: "pociągi" }],
    scams: [],
    rules: ["Alkohol powyżej 3,5% tylko w państwowych sklepach Systembolaget."],
    entry: EU_ENTRY, eu: true,
  },
  no: {
    name: "Norwegia",
    emergency: "112 (policja), 113 (pogotowie), 110 (straż)",
    plugs: "C/F", adapter: false, tapWater: "tak",
    tipping: "Nieobowiązkowy.",
    money: "NOK. Prawie wszędzie karta.",
    rideApps: [UBER, BOLT],
    transitApps: [{ name: "Ruter", what: "komunikacja w Oslo" }, { name: "Entur", what: "planer i bilety w całej Norwegii" }],
    scams: [],
    rules: ["Alkohol powyżej 4,7% tylko w sklepach Vinmonopolet.", "Norwegia jest poza UE (w EOG) — sprawdź roaming u operatora."],
    entry: "Wystarczy dowód osobisty (strefa Schengen). Karta EKUZ działa (EOG).", eu: true,
  },
  ch: {
    name: "Szwajcaria",
    emergency: "112 (117 — policja, 144 — pogotowie)",
    plugs: "J (polskie wtyczki płaskie często pasują, okrągłe z uziemieniem nie)", adapter: true, tapWater: "tak",
    tipping: "Wliczony; zaokrąglenie.",
    money: "CHF. Euro bywa przyjmowane po słabym kursie — płać kartą w CHF.",
    rideApps: [UBER],
    transitApps: [{ name: "SBB Mobile", what: "pociągi i komunikacja w całym kraju" }],
    scams: [],
    rules: ["Kraj poza UE: uważaj na roaming — może być bardzo drogi!", "Autostrady: winieta (także e-winieta)."],
    entry: "Wystarczy dowód osobisty (Schengen). Karta EKUZ działa.", eu: false,
  },
  gb: {
    name: "Wielka Brytania",
    emergency: "999 lub 112",
    plugs: "G (trzy prostokątne bolce)", adapter: true, tapWater: "tak",
    tipping: "10–12,5%; często doliczony jako „service charge” — wtedy nie dawaj więcej.",
    money: "GBP. Karta/telefon wszędzie.",
    rideApps: [UBER, BOLT, FREENOW],
    transitApps: [{ name: "Trainline", what: "bilety kolejowe" }],
    scams: ["Kieszonkowcy przy atrakcjach w Londynie i na Oxford Street.", "Nielicencjonowane „minicaby” zaczepiające na ulicy — tylko czarne taxi lub aplikacja."],
    rules: [
      "Ruch lewostronny — patrz najpierw w PRAWO przechodząc przez ulicę.",
      "Na ruchomych schodach stój po prawej.",
      "Roaming poza UE — sprawdź warunki operatora.",
    ],
    entry: "Paszport + elektroniczne zezwolenie ETA (składane online przed podróżą). Dowód osobisty nie wystarcza.", eu: false,
  },
  ie: {
    name: "Irlandia",
    emergency: "112 lub 999",
    plugs: "G", adapter: true, tapWater: "tak",
    tipping: "10–12,5% w restauracjach; w pubach nie.",
    money: "EUR.",
    rideApps: [FREENOW, { name: "Uber", what: "tylko taksówki" }],
    transitApps: [{ name: "TFI Live / Leap Card", what: "komunikacja w Dublinie" }],
    scams: [],
    rules: ["Ruch lewostronny."],
    entry: EU_ENTRY, eu: true,
  },
  is: {
    name: "Islandia",
    emergency: "112",
    plugs: "C/F", adapter: false, tapWater: "tak",
    tipping: "Nieobowiązkowy.",
    money: "ISK. Karta wszędzie, nawet na stacjach w odludnych miejscach.",
    rideApps: [{ name: "Hreyfill", what: "taksówki w Reykjavíku" }],
    scams: [],
    rules: [
      "Jazda poza drogami (off-road) jest surowo zakazana — bardzo wysokie mandaty.",
      "Sprawdzaj safetravel.is i vedur.is przed każdym wyjazdem — pogoda zmienia się błyskawicznie.",
    ],
    entry: "Wystarczy dowód osobisty (Schengen, EOG).", eu: true,
  },
  tr: {
    name: "Turcja",
    emergency: "112",
    plugs: "C/F", adapter: false, tapWater: "nie",
    tipping: "5–10% w restauracjach.",
    money: "TRY (lira). Kurs szybko się zmienia; płacąc kartą wybieraj TRY.",
    rideApps: [{ name: "BiTaksi", what: "zamawianie taksówek" }, { name: "Uber", what: "zamawia żółte taxi w Stambule" }],
    transitApps: [{ name: "İstanbulkart", what: "karta na całą komunikację w Stambule (metro, tramwaj, promy)" }],
    scams: [
      "Pucybut „gubiący” szczotkę — po podniesieniu żąda zapłaty za czyszczenie butów.",
      "„Przyjaciel” zapraszający do baru lub sklepu z dywanami — wysoki rachunek.",
      "Taksówki bez włączonego taksometru lub „dłuższą trasą” — zamawiaj przez aplikację.",
    ],
    rules: ["W meczetach: zakryte ramiona i nogi, kobiety chusta, zdjęte buty.", "Obraza państwa i jego symboli jest przestępstwem."],
    entry: "Paszport lub dowód osobisty (dla obywateli PL). Ubezpieczenie zdrowotne — koniecznie prywatne (EKUZ nie działa).", eu: false,
  },
  ma: {
    name: "Maroko",
    emergency: "19 (policja), 15 (pogotowie), 112 z komórki",
    plugs: "C/E", adapter: false, tapWater: "nie",
    tipping: "Oczekiwany: ok. 10% w restauracjach, drobne dla przewodników i bagażowych.",
    money: "MAD (dirham) — wymiana tylko w Maroku. Gotówka niezbędna na suku.",
    rideApps: [{ name: "Careem / inDrive", what: "przejazdy w dużych miastach" }],
    scams: [
      "„Ta droga jest zamknięta” / samozwańczy przewodnicy w medynach — prowadzą do sklepów.",
      "Henna na rękę bez pytania, a potem żądanie zapłaty.",
      "Taksówki petit taxi bez licznika — żądaj włączenia licznika (compteur).",
    ],
    rules: ["Targuj się na sukach — pierwsza cena bywa kilkukrotnie zawyżona.", "Pytaj o zgodę przed zrobieniem komuś zdjęcia."],
    entry: "Paszport (bez wizy do 90 dni). Prywatne ubezpieczenie.", eu: false,
  },
  eg: {
    name: "Egipt",
    emergency: "122 (policja), 123 (pogotowie), 126 (policja turystyczna)",
    plugs: "C/F", adapter: false, tapWater: "nie",
    tipping: "„Bakszysz” jest wszechobecny i oczekiwany — miej drobne.",
    money: "EGP. Wiza i drobne napiwki często w USD/EUR.",
    rideApps: [UBER, { name: "Careem", what: "przejazdy" }],
    scams: ["Naganiacze przy piramidach (wielbłądy, „bilety”, zdjęcia) — ustal cenę z góry albo odmów.", "„Darmowe” prezenty, za które potem trzeba zapłacić."],
    rules: ["Konserwatywny ubiór poza kurortami.", "Fotografowanie obiektów wojskowych i policji zabronione."],
    entry: "Paszport + wiza (e-wiza online lub na lotnisku). Prywatne ubezpieczenie.", eu: false,
  },
  us: {
    name: "Stany Zjednoczone",
    emergency: "911",
    plugs: "A/B (płaskie bolce), 120 V", adapter: true, tapWater: "tak",
    tipping: "Obowiązkowy zwyczaj: 18–22% w restauracjach, 1–2 USD za drinka, ~15% taxi.",
    money: "USD. Ceny na półkach są BEZ podatku (sales tax doliczany przy kasie).",
    rideApps: [UBER, { name: "Lyft", what: "przejazdy na aplikację" }],
    transitApps: [{ name: "Transit", what: "rozkłady komunikacji w wielu miastach" }, { name: "Amtrak", what: "pociągi" }],
    scams: ["Przebrane postaci na Times Square żądające pieniędzy za zdjęcie.", "Sprzedawcy „własnych płyt” wręczający CD, a potem żądający zapłaty."],
    rules: ["Alkohol od 21 lat; picie na ulicy zakazane.", "Opieka medyczna bardzo droga — ubezpieczenie z wysoką sumą obowiązkowo."],
    entry: "Paszport biometryczny + ESTA (wniosek online przed podróżą).", eu: false,
  },
  jp: {
    name: "Japonia",
    emergency: "110 (policja), 119 (pogotowie i straż)",
    plugs: "A/B, 100 V", adapter: true, tapWater: "tak",
    tipping: "NIE dawaj napiwków — bywa to odebrane jako niegrzeczne.",
    money: "JPY. Karta coraz częściej działa, ale gotówka nadal potrzebna (małe lokale, świątynie). Bankomaty w 7-Eleven przyjmują zagraniczne karty.",
    rideApps: [{ name: "GO", what: "najpopularniejsza aplikacja do taksówek" }, { name: "Uber", what: "zamawia taksówki w dużych miastach" }],
    transitApps: [{ name: "Suica / PASMO / ICOCA", what: "karta IC na całą komunikację (także w Apple Wallet); działa w sklepach" }, { name: "Japan Transit Planner (NAVITIME)", what: "dokładne połączenia z peronami" }],
    scams: ["Naganiacze w Kabukichō (Tokio) i Roppongi zapraszający do barów — rachunki na setki tysięcy jenów."],
    rules: [
      "W pociągach nie rozmawia się przez telefon, jest cicho.",
      "Jedzenie w trakcie chodzenia po ulicy jest źle widziane.",
      "Śmietników prawie nie ma — zabieraj śmieci ze sobą.",
      "Niektóre leki dostępne w PL (np. z pseudoefedryną) są w Japonii zakazane — sprawdź przed wyjazdem.",
      "Ostatnie pociągi metra odjeżdżają ok. północy.",
    ],
    entry: "Paszport (bez wizy do 90 dni). Prywatne ubezpieczenie.", eu: false,
  },
  th: {
    name: "Tajlandia",
    emergency: "191 (policja), 1669 (pogotowie), 1155 (policja turystyczna, po angielsku)",
    plugs: "A/B/C/O", adapter: false, tapWater: "nie",
    tipping: "Nieobowiązkowy; drobne za masaż i dobrą obsługę mile widziane.",
    money: "THB. Bankomaty pobierają stałą opłatę (ok. 220 THB) — wypłacaj większe kwoty naraz.",
    rideApps: [{ name: "Grab", what: "przejazdy, jedzenie — najpopularniejsza w Azji Płd.-Wsch." }, BOLT],
    transitApps: [{ name: "BTS SkyTrain / MRT", what: "kolej miejska w Bangkoku (płatność kartą zbliżeniową na części linii)" }],
    scams: [
      "„Wielki Pałac jest dziś zamknięty” — a potem przejażdżka tuk-tukiem do sklepu z klejnotami.",
      "Wypożyczalnie skuterów/skuterów wodnych obwiniające za „szkody” — rób zdjęcia sprzętu przed wypożyczeniem.",
      "Taksówki bez taksometru — „meter, please” albo Grab.",
    ],
    rules: [
      "Obraza rodziny królewskiej to ciężkie przestępstwo (także w internecie).",
      "W świątyniach zakryte ramiona i kolana, zdjęte buty.",
      "E-papierosy są w Tajlandii nielegalne — wysokie kary.",
      "Do jazdy skuterem potrzebujesz międzynarodowego prawa jazdy z kat. A — bez niego ubezpieczenie nie wypłaci.",
    ],
    entry: "Paszport. Zasady bezwizowe i formularz przyjazdu online (TDAC) się zmieniały — sprawdź aktualne wymogi.", eu: false,
  },
  ae: {
    name: "Zjednoczone Emiraty Arabskie",
    emergency: "999 (policja), 998 (pogotowie)",
    plugs: "G", adapter: true, tapWater: "raczej tak",
    tipping: "10–15% jeśli nie jest doliczony.",
    money: "AED. Karty wszędzie.",
    rideApps: [{ name: "Careem", what: "przejazdy i taxi" }, { name: "Uber", what: "przejazdy" }],
    transitApps: [{ name: "Nol / RTA Dubai", what: "karta i aplikacja na metro i autobusy w Dubaju" }],
    scams: [],
    rules: [
      "W metrze zakaz jedzenia i picia (mandaty), osobne wagony dla kobiet.",
      "Okazywanie czułości publicznie i picie alkoholu poza licencjonowanymi miejscami jest zakazane.",
      "Niektóre leki (np. z kodeiną) wymagają zezwolenia na wwóz.",
    ],
    entry: "Paszport (wiza przy wjeździe dla obywateli PL).", eu: false,
  },
  ge: {
    name: "Gruzja",
    emergency: "112",
    plugs: "C/F", adapter: false, tapWater: "raczej tak",
    tipping: "Często doliczony serwis 10–18%; poza tym 10%.",
    money: "GEL (lari).",
    rideApps: [BOLT, { name: "Yandex Go", what: "przejazdy" }],
    transitApps: [{ name: "Tbilisi Transport / Metromoney", what: "komunikacja w Tbilisi" }],
    scams: ["Bary z „poznaną w internecie” osobą — rachunek na setki dolarów."],
    rules: ["Ruch drogowy agresywny — ostrożnie na przejściach.", "Nie wjeżdżaj przez Abchazję/Osetię Płd. (okupowane terytoria)."],
    entry: "Paszport lub dowód osobisty. Prywatne ubezpieczenie (wymagane).", eu: false,
  },
  me: {
    name: "Czarnogóra",
    emergency: "112",
    plugs: "C/F", adapter: false, tapWater: "raczej tak",
    tipping: "Ok. 10%.",
    money: "EUR (bez członkostwa w strefie euro).",
    rideApps: [],
    scams: ["Taksówki bez licznika — ustal cenę z góry."],
    rules: ["Kraj poza UE — roaming może być drogi; kup lokalną kartę SIM lub eSIM."],
    entry: "Paszport lub dowód osobisty. Prywatne ubezpieczenie.", eu: false,
  },
  al: {
    name: "Albania",
    emergency: "112 (129 — policja, 127 — pogotowie)",
    plugs: "C/F", adapter: false, tapWater: "nie",
    tipping: "Ok. 10% w restauracjach.",
    money: "ALL (lek). Gotówka przydatna.",
    rideApps: [],
    scams: ["Taksówki z lotniska w Tiranie — ustal cenę z góry."],
    rules: ["Kraj poza UE — roaming może być drogi."],
    entry: "Paszport lub dowód osobisty. Prywatne ubezpieczenie.", eu: false,
  },
  cy: {
    name: "Cypr",
    emergency: "112",
    plugs: "G", adapter: true, tapWater: "raczej tak",
    tipping: "Ok. 10%.",
    money: "EUR (na północy TRY).",
    rideApps: [BOLT],
    scams: [],
    rules: ["Ruch lewostronny.", "Przejście na Cypr Północny: zabierz dowód/paszport."],
    entry: EU_ENTRY, eu: true,
  },
  mt: {
    name: "Malta",
    emergency: "112",
    plugs: "G", adapter: true, tapWater: "raczej tak",
    tipping: "5–10%.",
    money: "EUR.",
    rideApps: [BOLT, UBER, { name: "eCabs", what: "lokalne taxi" }],
    transitApps: [{ name: "Tallinja", what: "autobusy Malta Public Transport" }],
    scams: [],
    rules: ["Ruch lewostronny."],
    entry: EU_ENTRY, eu: true,
  },
  ro: {
    name: "Rumunia",
    emergency: "112",
    plugs: "C/F", adapter: false, tapWater: "raczej tak",
    tipping: "Ok. 10%.",
    money: "RON (lej).",
    rideApps: [BOLT, UBER],
    scams: ["Taksówki z ulicy/z lotniska z zawyżoną taryfą — sprawdź stawkę na drzwiach lub zamów Bolt."],
    rules: [],
    entry: EU_ENTRY, eu: true,
  },
  bg: {
    name: "Bułgaria",
    emergency: "112",
    plugs: "C/F", adapter: false, tapWater: "raczej tak",
    tipping: "Ok. 10%.",
    money: "Bułgaria przeszła na euro od 1.01.2026 — w okresie przejściowym spotkasz też ceny w lewach.",
    rideApps: [BOLT, UBER],
    scams: ["Kantory z ukrytymi opłatami w kurortach.", "Taksówki „podobne” do znanych korporacji z wyższą taryfą — sprawdź cennik na szybie."],
    rules: ["Kiwanie głową w górę-dół może znaczyć „nie”, a na boki „tak”."],
    entry: EU_ENTRY, eu: true,
  },
  si: {
    name: "Słowenia",
    emergency: "112 (113 — policja)",
    plugs: "C/F", adapter: false, tapWater: "tak",
    tipping: "5–10%.",
    money: "EUR.",
    rideApps: [UBER, BOLT],
    scams: [],
    rules: ["Autostrady: e-winieta."],
    entry: EU_ENTRY, eu: true,
  },
  lt: { name: "Litwa", emergency: "112", plugs: "C/F", adapter: false, tapWater: "tak", tipping: "Ok. 10%.", money: "EUR.", rideApps: [BOLT, UBER], transitApps: [{ name: "Trafi / m.Ticket", what: "bilety komunikacji w Wilnie" }], scams: [], rules: [], entry: EU_ENTRY, eu: true },
  lv: { name: "Łotwa", emergency: "112", plugs: "C/F", adapter: false, tapWater: "tak", tipping: "Ok. 10%.", money: "EUR.", rideApps: [BOLT, UBER], scams: ["Bary w Rydze z „poznanymi” osobami — zawyżone rachunki."], rules: [], entry: EU_ENTRY, eu: true },
  ee: { name: "Estonia", emergency: "112", plugs: "C/F", adapter: false, tapWater: "tak", tipping: "Nieobowiązkowy, ok. 5–10%.", money: "EUR.", rideApps: [BOLT, UBER], scams: [], rules: ["W Tallinnie komunikacja jest bezpłatna tylko dla mieszkańców — turyści kupują bilet."], entry: EU_ENTRY, eu: true },
  fi: { name: "Finlandia", emergency: "112", plugs: "C/F", adapter: false, tapWater: "tak", tipping: "Nieobowiązkowy.", money: "EUR.", rideApps: [UBER, BOLT], transitApps: [{ name: "HSL", what: "komunikacja w Helsinkach" }], scams: [], rules: [], entry: EU_ENTRY, eu: true },
};

/** Ogólne aplikacje przydatne w każdym mieście. */
export const UNIVERSAL_APPS: AppInfo[] = [
  { name: "Google Maps", what: "trasy komunikacją z rozkładami na żywo; pobierz mapę offline", url: "https://www.google.com/maps" },
  { name: "Moovit", what: "rozkłady i alerty komunikacji w ponad 3000 miast", url: "https://moovitapp.com" },
  { name: "Citymapper", what: "najlepszy planer w dużych miastach (gdzie wysiąść, który wagon)", url: "https://citymapper.com" },
  { name: "Omio / Trainline", what: "porównanie i zakup pociągów i autobusów między miastami" },
  { name: "Airalo / Holafly (eSIM)", what: "tani internet poza UE bez wymiany karty SIM" },
];

/** Strona MSZ z ostrzeżeniami dla podróżujących i rejestracja Odyseusz. */
export const MSZ_LINKS = [
  { label: "MSZ: informacje i ostrzeżenia dla podróżujących", url: "https://www.gov.pl/web/dyplomacja/informacje-dla-podrozujacych" },
  { label: "Odyseusz — zgłoś podróż do MSZ", url: "https://odyseusz.msz.gov.pl" },
];

export function countryInfo(code?: string): CountryInfo | undefined {
  return code ? COUNTRIES[code.toLowerCase()] : undefined;
}

/** Kod kraju po polskiej nazwie (dla podróży bez współrzędnych). */
export function countryCodeByName(name: string): string | undefined {
  const n = name.trim().toLowerCase();
  if (!n) return undefined;
  return Object.entries(COUNTRIES).find(([, c]) => c.name.toLowerCase() === n)?.[0];
}
