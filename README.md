# TripPilot

Planer podróży i album wspomnień: przed wyjazdem układa plan dnia z miejscami sprawdzonymi na mapie, a po powrocie robi ze zdjęć album, mapę, film i plakat.

## Funkcje

- **Plan dnia:** z pomocą AI (Gemini) albo ręcznie; miejsca sprawdzane w OpenStreetMap, godziny i koszty
- **Mapa:** trasa każdego dnia, zapis do PNG, nawigacja w Mapach Google
- **Przygotowania:** pogoda, budżet w wielu walutach (kursy NBP), lista pakowania, eksport do kalendarza, wydruk
- **Wspomnienia:** import do 500 zdjęć i podział na dni według daty, album, mapa zdjęć
- **Film, GIF i plakat z trasą:** powstają w przeglądarce, zdjęcia nie trafiają do zewnętrznych usług
- **Wspólne podróże:** zaproszenie linkiem i wspólna edycja; pamiętnik widzi tylko autor

## Uruchomienie

Wymaga Node.js 22.13 lub nowszego.

```bash
npm install
npm run dev    # http://localhost:3000
```

Pierwsze założone konto jest administratorem. Wersja produkcyjna: `npm run build` i `npm start`. Podróże są w `data/trippilot.db`, zdjęcia w `data/uploads/`.

## Konfiguracja

| Zmienna | Opis |
| --- | --- |
| `GEMINI_API_KEY` | Klucz do planu od AI ([darmowy](https://aistudio.google.com/apikey)); można go też wkleić w Ustawieniach. Bez niego działa cała reszta |
| `TRIPPILOT_HOSTS` | Adresy, pod którymi aplikacja odpowiada, po przecinku |
| `TRIPPILOT_TRUST_PROXY` | `1` tylko za reverse proxy: limit logowań liczony osobno dla każdego IP |

## Hosting

Domyślnie aplikacja działa tylko na tym komputerze. Żeby zaprosić innych:

```bash
npm run build
TRIPPILOT_HOSTS=192.168.1.20 npm run start:public
# Windows PowerShell: $env:TRIPPILOT_HOSTS="192.168.1.20"; npm run start:public
```

Podaj adres komputera w sieci domowej albo domenę. Poza siecią domową wymagany jest HTTPS (reverse proxy) i trwały dysk na katalog `data/`.

## Bezpieczeństwo

Hasła haszowane scryptem, sesje w bazie jako skróty, limit prób logowania, kontrola pochodzenia żądań, ścisłe CSP i sprawdzanie zawartości zdjęć. Zdjęcia tracą dane EXIF przed wysłaniem, a datę i położenie widzi tylko autor. Równoczesne zmiany dwóch osób nie nadpisują się.

## Budowa

Next.js 15, React 19, TypeScript, Tailwind CSS 4, Leaflet i wbudowane w Node.js SQLite. Dane: OpenStreetMap, Open-Meteo, NBP, Google Gemini.

```
src/    strony, API i logika
data/   baza i zdjęcia (poza gitem)
```

Plany rozwoju: [TODO.md](TODO.md).

## Autor

[Kamil](https://github.com/kkamilll). Wszelkie prawa zastrzeżone.
