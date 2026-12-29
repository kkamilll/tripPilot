import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Inter } from "next/font/google";
import { ToastProvider } from "@/components/ui/Toast";
import "./globals.css";

// Czcionki pobierane przy buildzie i serwowane z własnej domeny (CSP: font-src 'self').
const body = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-body", display: "swap" });
const head = Bricolage_Grotesque({
  subsets: ["latin", "latin-ext"],
  variable: "--font-head",
  display: "swap",
  weight: ["500", "600", "700"],
});

export const metadata: Metadata = {
  title: "TripPilot: planer podróży",
  description: "Kompletne plany dnia od AI z miejscami sprawdzonymi na mapie, budżet, pogoda, pakowanie i pamiętnik podróży.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f2ee" },
    { media: "(prefers-color-scheme: dark)", color: "#121211" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pl" className={`${body.variable} ${head.variable}`}>
      <body className="min-h-dvh antialiased">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
