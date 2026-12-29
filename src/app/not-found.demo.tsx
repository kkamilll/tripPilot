"use client";

/**
 * Podróż założona w demo nie ma własnego pliku HTML, więc GitHub Pages podaje dla niej 404.html.
 * Ta strona odczytuje id z adresu i pokazuje podróż zapisaną w tej karcie.
 */
import Link from "next/link";
import React, { Suspense, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { TripPage } from "@/components/trip/TripPage";

export default function NotFound() {
  const [id, setId] = useState<string | null | undefined>(undefined);
  useEffect(() => setId(/\/trips\/([\w-]{1,80})\/?$/.exec(window.location.pathname)?.[1] ?? null), []);
  if (id === undefined) return null;
  if (id)
    return (
      <AppShell>
        <Suspense>
          <TripPage id={id} />
        </Suspense>
      </AppShell>
    );
  return (
    <div className="grid min-h-dvh place-items-center text-center">
      <p>
        Nie ma takiej strony. <Link href="/" className="font-medium text-brand-ink hover:underline">Wróć do podróży</Link>
      </p>
    </div>
  );
}
