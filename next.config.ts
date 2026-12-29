import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

/**
 * Content Security Policy.
 * Przeglądarka rozmawia wyłącznie z własnym serwerem (connect-src 'self'): wyszukiwanie miejsc,
 * pogoda, kursy walut i AI idą przez nasze API, więc nawet wstrzyknięty skrypt nie wyśle danych na zewnątrz.
 * Obrazy: kafelki mapy OpenStreetMap + zdjęcia z własnego serwera.
 * media-src blob:: podgląd filmu nagranego w przeglądarce (Studio wspomnień).
 * 'unsafe-inline' dla skryptów jest wymagane przez skrypty hydracji Next.js bez nonce;
 * 'unsafe-eval' i ws: tylko w trybie deweloperskim (HMR).
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://tile.openstreetmap.org",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  `connect-src 'self'${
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
    value: "camera=(), microphone=(), geolocation=(self), payment=(), usb=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  // Bez Strict-Transport-Security: lokalnie działa http://localhost, a na serwerze HTTPS dodaje reverse proxy.
];

/**
 * Wersja demo (npm run build:demo): statyczne strony bez serwera. Rozszerzenie .demo.tsx
 * wybiera tylko strony demo, więc API i middleware w ogóle do niej nie trafiają.
 */
const demoConfig: NextConfig = {
  reactStrictMode: true,
  output: "export",
  basePath: process.env.NEXT_PUBLIC_BASE_PATH,
  // Adresy z ukośnikiem: bez tego strona główna w podkatalogu szuka pliku poza nim.
  trailingSlash: true,
  // Dwa wpisy, bo z jednym Next.js 15 źle składa nazwy plików.
  pageExtensions: ["demo.tsx", "demo.ts"],
};

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default process.env.TRIPPILOT_DEMO === "1" ? demoConfig : nextConfig;
