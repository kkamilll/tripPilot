import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

/**
 * Content Security Policy.
 * Dozwolone zewnętrzne usługi: Gemini/OpenAI (opcjonalny bot), Nominatim (wyszukiwanie miejsc),
 * NBP (kursy walut), Open-Meteo (prognoza pogody), Wikipedia (atrakcje w okolicy),
 * Overpass / OpenStreetMap (restauracje, bary, punkty widokowe, komunikacja), Wikivoyage + Wikidata
 * (przewodnik: komunikacja, bezpieczeństwo), opcjonalnie Google Places (oceny ★).
 * Obrazy: kafelki OSM, mapa komunikacji memomaps.de, miniatury z Wikimedia Commons.
 * geolocation=(self): przycisk „Moja lokalizacja” na mapie (przeglądarka i tak pyta o zgodę).
 * - connect-src: przeglądarka może rozmawiać TYLKO z własnym serwerem i oficjalnymi API
 *   Gemini/OpenAI — nawet gdyby ktoś wstrzyknął skrypt, nie wyśle klucza API na obcy serwer.
 * - img-src: kafelki mapy OpenStreetMap + lokalne zasoby.
 * - 'unsafe-inline' dla skryptów jest wymagane przez skrypty hydracji Next.js bez nonce;
 *   'unsafe-eval' i ws: tylko w trybie deweloperskim (HMR).
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://tile.openstreetmap.org https://tileserver.memomaps.de https://upload.wikimedia.org https://thumb.wikimedia.org",
  "font-src 'self' data:",
  `connect-src 'self' https://generativelanguage.googleapis.com https://api.openai.com https://nominatim.openstreetmap.org https://api.nbp.pl https://api.open-meteo.com https://pl.wikipedia.org https://en.wikipedia.org https://overpass-api.de https://maps.mail.ru https://overpass.private.coffee https://overpass.kumi.systems https://pl.wikivoyage.org https://en.wikivoyage.org https://www.wikidata.org https://places.googleapis.com https://routing.openstreetmap.de${
    isDev ? " ws: wss:" : ""
  }`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(self), payment=(), usb=(), interest-cohort=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  // Bez Strict-Transport-Security: aplikacja działa tylko lokalnie po http://localhost.
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
