"use client";

import { Loader2, MapPin, Search } from "lucide-react";
import React, { useState } from "react";
import { searchPlaces, type Place } from "@/lib/api/geocode";

/**
 * Wyszukiwarka miejsc (OpenStreetMap). Szuka dopiero po Enter / kliknięciu,
 * zgodnie z zasadami Nominatim (bez autouzupełniania przy każdym klawiszu).
 */
export function PlaceSearch({
  onPick,
  near,
  placeholder = "Szukaj miejsca…",
  initial = "",
  onQueryChange,
}: {
  onPick: (p: Place) => void;
  near?: { lat: number; lng: number };
  placeholder?: string;
  initial?: string;
  onQueryChange?: (q: string) => void;
}) {
  const [q, setQ] = useState(initial);
  const [results, setResults] = useState<Place[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    if (q.trim().length < 2 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const found = await searchPlaces(q, { near, limit: 6 });
      setResults(found);
      if (!found.length) setError("Nic nie znalazłem. Spróbuj dopisać miasto albo ulicę.");
    } catch {
      setError("Wyszukiwarka nie odpowiada. Sprawdź internet.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative">
      <div className="flex gap-2">
        <input
          className="field"
          value={q}
          placeholder={placeholder}
          onChange={(e) => {
            setQ(e.target.value);
            onQueryChange?.(e.target.value);
            setResults(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              run();
            }
            if (e.key === "Escape" && results) {
              e.stopPropagation();
              setResults(null);
            }
          }}
        />
        <button
          type="button"
          onClick={run}
          disabled={busy || q.trim().length < 2}
          className="grid size-[38px] shrink-0 place-items-center rounded-xl border border-line bg-panel text-ink-2 hover:border-line-strong disabled:opacity-50"
          aria-label="Szukaj na mapie"
          title="Szukaj na mapie"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
        </button>
      </div>
      {error && <p className="mt-1 text-[11px] text-warn">{error}</p>}
      {results && results.length > 0 && (
        <ul className="scroll-thin absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-xl border border-line bg-panel p-1 shadow-xl">
          {results.map((p) => (
            <li key={`${p.lat},${p.lng},${p.label}`}>
              <button
                type="button"
                className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-chip"
                onClick={() => {
                  setQ(p.name);
                  setResults(null);
                  onPick(p);
                }}
              >
                <MapPin className="mt-0.5 size-4 shrink-0 text-brand" />
                <span className="min-w-0">
                  <span className="block truncate font-medium text-ink">{p.name}</span>
                  <span className="block truncate text-xs text-muted">{p.label}</span>
                </span>
              </button>
            </li>
          ))}
          <li className="px-2.5 py-1 text-[10px] text-muted">© OpenStreetMap</li>
        </ul>
      )}
    </div>
  );
}
