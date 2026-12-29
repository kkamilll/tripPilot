# Hosting

## Porównanie

| | GitHub Pages | Na komputerze | VPS | Render itp. | Później |
| --- | --- | --- | --- | --- | --- |
| **Baza** | Brak | SQLite | SQLite | SQLite na trwałym dysku | PostgreSQL |
| **Gdzie są dane** | Fikcyjne, w karcie przeglądarki | Katalog `data/` | Katalog `data/` na serwerze | Podłączony dysk | Serwer bazy i magazyn plików |
| **HTTPS** | Jest | Niepotrzebny | Reverse proxy, np. Caddy | Jest | Zależy od hostingu |
| **Zmiany w kodzie** | Brak, demo jest gotowe | Brak | Brak | Brak | `src/server/` (baza i zdjęcia) |

## GitHub Pages (demo)

1. W repozytorium: Settings → Pages → Source: **GitHub Actions**.
2. Wypchnij zmiany do `main`. Demo zbuduje i opublikuje workflow `demo.yml`.

Adres demo bierze się z nazwy repozytorium. Przy ręcznym budowaniu można go zmienić przez `DEMO_BASE_PATH`.

## Na komputerze i w sieci domowej

Tylko dla siebie: `npm run build` i `npm start`.

Dla osób w tej samej sieci podaj adres komputera (tu przykładowy):

```bash
TRIPPILOT_HOSTS=192.168.1.20 npm run start:public
# PowerShell: $env:TRIPPILOT_HOSTS="192.168.1.20"; npm run start:public
```

Bez HTTPS hasła idą siecią otwartym tekstem, więc rób to tylko w zaufanej sieci.

## VPS

1. Zainstaluj Node.js 22.13 lub nowszy i [Caddy](https://caddyserver.com/), skieruj domenę na serwer.
2. Pobierz kod, potem `npm ci` i `npm run build`.
3. Uruchom aplikację jako usługę (np. systemd) poleceniem `npm start` ze zmiennymi:

   ```
   TRIPPILOT_HOSTS=trip.example.com
   TRIPPILOT_TRUST_PROXY=1
   TRIPPILOT_SIGNUP=invite
   ```

4. W `Caddyfile` wpisz (certyfikat HTTPS Caddy pobierze sam):

   ```
   trip.example.com {
     header Strict-Transport-Security "max-age=31536000"
     reverse_proxy 127.0.0.1:3000
   }
   ```

5. Od razu załóż pierwsze konto, bo to ono jest administratorem.

## Render i podobne

1. Utwórz usługę Node: build `npm ci && npm run build`, start `npm run start:public`.
2. Podłącz trwały dysk, np. w `/var/data`. Bez niego baza i zdjęcia znikną przy każdym wdrożeniu.
3. Ustaw `TRIPPILOT_DB=/var/data/trippilot.db`, `PORT=3000` i te same zmienne co dla VPS, z adresem usługi w `TRIPPILOT_HOSTS`.
4. Uruchamiaj tylko jedną instancję i od razu załóż pierwsze konto.

## Kopia zapasowa

Zatrzymaj aplikację i skopiuj cały katalog `data/` (baza i zdjęcia). Żeby przywrócić dane, wgraj go z powrotem.

## Później

PostgreSQL ma sens dopiero przy kilku serwerach naraz. Wtedy trzeba:

1. Zastąpić `src/server/db.ts` i zapytania SQL w `src/server/` klientem PostgreSQL (zapytania staną się asynchroniczne).
2. Przenieść zdjęcia z dysku do magazynu plików.
3. Trzymać limity prób logowania w bazie, a nie w pamięci procesu.
