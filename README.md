# TripPilot

Planer podróży, który układa sensowny plan dnia z prawdziwych miejsc: atrakcje, restauracje, noclegi i komunikacja miejska w jednym miejscu.

## Funkcje

- **Inteligentny plan dnia**: czasy pobytu i przejść, godziny otwarcia, ostrzeżenia, stałe godziny rezerwacji; miejsca blisko siebie trafiają na ten sam dzień
- **Odkrywaj**: popularne i viralowe atrakcje, lokale z ocenami i szacunkiem cen, noclegi z linkami do Booking i Airbnb
- **Mapa**: trasy dni, atrakcje, jedzenie, stacje, apteki, bankomaty i toalety
- **Przewodnik**: komunikacja miejska, aplikacje, bilety, lokalne zasady i oszustwa na turystów
- **Budżet i pakowanie**: wydatki w wielu walutach (kursy NBP), lista rzeczy pod pogodę
- **Asystent**: działa bez klucza; opcjonalnie Gemini lub OpenAI z wyszukiwaniem w sieci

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

Podróże zapisują się w lokalnej bazie `data/trippilot.db`, która tworzy się przy pierwszym uruchomieniu. Klucze API zostają w przeglądarce.

## Bezpieczeństwo

Aplikacja nasłuchuje tylko na `127.0.0.1` i odrzuca żądania z innych adresów. Chronią ją ścisła polityka CSP, walidacja wszystkich danych wejściowych oraz kontrola pochodzenia żądań zapisu.

## Licencja

Wszelkie prawa zastrzeżone.
