"use client";

/** Pasek „Wersja demo” i uruchomienie udawanego serwera, zanim strona wyśle pierwsze zapytanie. */
import React from "react";
import { installDemoBackend, resetDemo } from "@/demo/backend";

if (typeof window !== "undefined") installDemoBackend();

export function DemoShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <p className="bg-ink px-4 py-1.5 text-center text-xs text-panel print:hidden">
        Wersja demo: dane są fikcyjne, a zmiany zostają tylko w tej karcie.{" "}
        <button
          type="button"
          className="underline"
          onClick={() => {
            resetDemo();
            window.location.reload();
          }}
        >
          Zacznij od nowa
        </button>
        {" · "}
        <a className="underline" href="https://github.com/kkamilll/tripPilot">Kod na GitHubie</a>
      </p>
      {children}
    </>
  );
}
