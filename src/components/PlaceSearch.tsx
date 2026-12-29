"use client";

/** Pole z podpowiedziami miejsc (OpenStreetMap przez /api/places). */
import { Loader2, MapPin, Search } from "lucide-react";
import React, { useEffect, useId, useRef, useState } from "react";
import { api } from "@/hooks/api";

export interface PlaceHit {
  name: string;
  address: string;
  lat: number;
  lng: number;
  country: string;
  countryCode: string;
  kind: string;
}

export function PlaceSearch({
  value,
  onChange,
  onPick,
  near,
  placeholder,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  onPick: (p: PlaceHit) => void;
  near?: { lat: number; lng: number } | null;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const [results, setResults] = useState<PlaceHit[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(-1);
  const [failed, setFailed] = useState(false);
  const skip = useRef(false);
  const listId = useId();

  useEffect(() => {
    if (skip.current) {
      skip.current = false;
      return;
    }
    const q = value.trim();
    if (q.length < 3) {
      setResults([]);
      return;
    }
    let alive = true;
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const params = new URLSearchParams({ q });
        if (near) {
          params.set("lat", String(near.lat));
          params.set("lng", String(near.lng));
        }
        const r = await api<{ results: PlaceHit[] }>(`/api/places?${params}`);
        if (alive) {
          setResults(r.results);
          setFailed(false);
          setOpen(true);
          setActive(-1);
        }
      } catch {
        if (alive) setFailed(true);
      } finally {
        if (alive) setBusy(false);
      }
    }, 450);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, near?.lat, near?.lng]);

  function pick(p: PlaceHit) {
    skip.current = true;
    onPick(p);
    setOpen(false);
    setResults([]);
  }

  function onKey(e: React.KeyboardEvent) {
    if (!open || !results.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (a + 1) % results.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (a <= 0 ? results.length - 1 : a - 1));
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault();
      pick(results[active]);
    } else if (e.key === "Escape") setOpen(false);
  }

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
      <input
        className="field pl-9 pr-9"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onKeyDown={onKey}
        onFocus={() => results.length && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder={placeholder ?? "Szukaj miejsca…"}
        autoFocus={autoFocus}
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        maxLength={200}
      />
      {busy && <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted" />}
      {open && (results.length > 0 || failed) && (
        <ul id={listId} role="listbox" className="absolute inset-x-0 top-full z-[1100] mt-1 max-h-72 overflow-y-auto rounded-xl border border-line bg-panel py-1 shadow-xl">
          {failed && <li className="px-3 py-2 text-sm text-muted">Wyszukiwarka chwilowo nie działa</li>}
          {results.map((r, i) => (
            <li
              key={`${r.lat},${r.lng},${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(r);
              }}
              className={`flex cursor-pointer items-start gap-2 px-3 py-2 text-sm ${i === active ? "bg-chip" : "hover:bg-chip"}`}
            >
              <MapPin className="mt-0.5 size-4 shrink-0 text-muted" />
              <span className="min-w-0">
                <span className="block truncate font-medium text-ink">{r.name}</span>
                <span className="block truncate text-xs text-muted">{[r.address, r.country].filter(Boolean).join(" · ")}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
