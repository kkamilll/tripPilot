# TripPilot

Planer podróży, który układa sensowny plan dnia z prawdziwych miejsc: atrakcje, restauracje, noclegi i komunikacja miejska w jednym miejscu. Do tego wspólne planowanie ze znajomymi, dziennik ze zdjęciami po powrocie i nawigacja po dworcu do peronu.

Od wersji 3 TripPilot łączy trzy dawne aplikacje: **TripPilot** (planowanie), **TripDiary** (dziennik, konta, zaproszenia) i **TripHelper** (dworzec).

## Funkcje

- **Inteligentny plan dnia**: czasy pobytu i przejść, godziny otwarcia, ostrzeżenia, stałe godziny rezerwacji; miejsca blisko siebie trafiają na ten sam dzień
- **Odkrywaj**: popularne i viralowe atrakcje, lokale z ocenami i szacunkiem cen, noclegi z linkami do Booking i Airbnb
- **Mapa**: trasy dni, atrakcje, jedzenie, stacje, apteki, bankomaty i toalety
- **Przewodnik**: komunikacja miejska, aplikacje, bilety, lokalne zasady i oszustwa na turystów
- **Budżet i pakowanie**: wydatki w wielu walutach (kursy NBP), lista rzeczy pod pogodę
- **Asystent**: działa bez klucza; opcjonalnie Gemini lub OpenAI z wyszukiwaniem w sieci
- **Konta i wspólne podróże**: logowanie, zaproszenie linkiem, wspólna edycja planu, budżetu i dziennika; właściciel może usuwać osoby i wyłączyć link
- **Dziennik**: wspomnienia z każdego dnia z oceną ★ i zdjęciami (widocznymi tylko dla osób z dostępem do podróży); wyszukiwanie i filtry Wszystkie / Moje / Udostępnione
- **Dworzec** (`/dworzec`, bez logowania): jak dojść na peron krok po kroku, z opcją bez schodów; Warszawa Centralna na danych OpenStreetMap i dworzec demo

## Technologie

Next.js 15 · React 19 · TypeScript · Tailwind CSS 4 · Leaflet · SQLite (`node:sqlite`)

Dane miejsc: OpenStreetMap, Wikipedia, Wikivoyage, Open-Meteo, opcjonalnie Google Places.

## Uruchomienie

Wymagany Node.js 22.13 lub nowszy.

```bash
npm install
npm run dev
```

Aplikacja działa pod `http://localhost:3000`. Wersja produkcyjna: `npm run build` i `npm start`.

Przy pierwszym uruchomieniu załóż konto. Podróże zapisują się w bazie `data/trippilot.db`, a zdjęcia w `data/uploads/`. Podróże z wcześniejszej wersji (bez kont) przejmuje pierwsze założone konto. Klucze API zostają w przeglądarce.

## Wspólne podróże (dostęp z sieci)

Domyślnie aplikacja działa tylko na tym komputerze, więc link z zaproszeniem otworzy się tylko tutaj. Żeby znajomi mogli dołączyć:

```bash
npm run build
# Windows PowerShell: $env:TRIPPILOT_HOSTS="192.168.1.20"; npm run start:public
TRIPPILOT_HOSTS=192.168.1.20 npm run start:public
```

`TRIPPILOT_HOSTS` to lista adresów (oddzielonych przecinkami), pod którymi aplikacja ma odpowiadać: adres komputera w sieci domowej albo domena. Poza siecią domową wystaw aplikację przez HTTPS (np. reverse proxy); wtedy ciasteczko sesji dostaje flagę `Secure`.

Za takim proxy ustaw też `TRIPPILOT_TRUST_PROXY=1`: limit prób logowania liczy wtedy próby osobno dla każdego adresu IP (z nagłówka `X-Forwarded-For` dopisanego przez proxy). Bez proxy nie włączaj tej opcji, bo ten nagłówek może podać każdy; limit działa wtedy na konto (10 nieudanych prób w 15 minut).

## Dane dworca

Plan Warszawy Centralnej (`src/lib/station/warszawa-centralna.json`) jest generowany z surowych danych OpenStreetMap: `node tools/station/build-centralna.cjs`. Dane © współtwórcy OpenStreetMap (ODbL).

## Bezpieczeństwo

Domyślnie aplikacja nasłuchuje tylko na `127.0.0.1` i odrzuca żądania z adresów spoza `TRIPPILOT_HOSTS`. Hasła są haszowane algorytmem scrypt, sesja to losowy token w ciasteczku HttpOnly (w bazie tylko jego skrót), a próby logowania są ograniczane. Każda podróż ma numer wersji, więc równoczesne zmiany dwóch osób nie nadpisują się po cichu. Typ zdjęć jest sprawdzany po zawartości pliku. Chronią ją ścisła polityka CSP, walidacja wszystkich danych wejściowych oraz kontrola pochodzenia żądań zapisu.

## Licencja

Wszelkie prawa zastrzeżone.
