# TripPilot

Planer podróży i album wspomnień: przed wyjazdem układa plan dnia z miejscami na mapie, a po powrocie robi ze zdjęć album, film i plakat.

**[Zobacz demo](https://kkamilll.github.io/TripPilot/)** (fikcyjne dane, bez zakładania konta)

![Plan dnia w TripPilot](docs/screenshot.png)

## Funkcje

- **Plan dnia:** z pomocą AI (Gemini) albo ręcznie, z godzinami, kosztami i miejscami z OpenStreetMap
- **Mapa:** trasa każdego dnia, zapis do PNG, nawigacja w Mapach Google
- **Przygotowania:** pogoda, budżet w wielu walutach (kursy NBP) z rozliczeniem między osobami, lista pakowania, eksport do kalendarza, wydruk
- **Wspomnienia:** import do 500 zdjęć naraz, podział na dni według daty, album i mapa zdjęć
- **Film, GIF i plakat z trasą:** powstają w przeglądarce
- **Wspólne podróże:** zaproszenie linkiem i wspólna edycja, a pamiętnik widzi tylko autor

## Uruchomienie

Wymaga Node.js 22.13 lub nowszego.

```bash
git clone https://github.com/kkamilll/TripPilot.git
cd TripPilot
npm install
npm run build
npm start      # http://localhost:3000
```

Pierwsze założone konto jest administratorem. Do pracy nad kodem: `npm run dev`, testy: `npm test`, demo do katalogu `out/`: `npm run build:demo`.

## Konfiguracja

Wszystkie zmienne środowiskowe są opcjonalne.

| Zmienna | Opis |
| --- | --- |
| `GEMINI_API_KEY` | Klucz do planu od AI ([darmowy](https://aistudio.google.com/apikey)). Można go też wkleić w Ustawieniach |
| `GEMINI_MODEL` | Model Gemini, domyślnie `gemini-2.5-flash` |
| `TRIPPILOT_DB` | Plik bazy, domyślnie `data/trippilot.db`. Zdjęcia są obok, w `uploads/` |
| `TRIPPILOT_HOSTS` | Dodatkowe adresy, pod którymi aplikacja odpowiada, po przecinku |
| `TRIPPILOT_SIGNUP` | `invite`: nowe konto tylko z linku z zaproszeniem |
| `TRIPPILOT_TRUST_PROXY` | `1` tylko za reverse proxy: limit logowań liczony osobno dla każdego IP |

## Hosting

| | Gdzie | Baza | Co trzeba zrobić |
| --- | --- | --- | --- |
| **Teraz** | Demo na GitHub Pages, aplikacja na własnym komputerze | Demo: brak, komputer: SQLite | Nic, wystarczy [uruchomić](#uruchomienie) |
| **Może być** | VPS albo Render z trwałym dyskiem | SQLite | Ustawić domenę, HTTPS i kopie zapasowe |
| **Później** | Kilka serwerów naraz | PostgreSQL | Przepisać warstwę bazy i przenieść zdjęcia |

Kroki: [docs/hosting.md](docs/hosting.md).

## Bezpieczeństwo

- Hasła haszowane scryptem, w bazie tylko skróty sesji, limit prób logowania
- Dostęp do podróży, wpisów i zdjęć sprawdzany przy każdym zapytaniu
- Kontrola pochodzenia żądań, lista dozwolonych adresów, Content Security Policy
- Zdjęcia JPG i WebP tracą dane EXIF przed wysłaniem, a datę i położenie widzi tylko autor
- Klucz AI zostaje na serwerze

Domyślnie aplikacja odpowiada tylko na tym komputerze.

## Budowa

Next.js 15, React 19, TypeScript, Tailwind CSS 4, Leaflet i SQLite wbudowane w Node.js. Dane: OpenStreetMap, Open-Meteo, NBP, Google Gemini.

```
src/app/          strony i API
src/components/   widoki
src/server/       konta, baza, AI i usługi zewnętrzne
src/lib/          logika wspólna dla serwera i przeglądarki
src/demo/         dane i udawany serwer wersji demo
tests/            testy (Vitest)
data/             baza i zdjęcia (poza gitem)
```

Pomysły i braki: [TODO.md](TODO.md).

## Autor i licencja

[Kamil](https://github.com/kkamilll). Wszelkie prawa zastrzeżone.
