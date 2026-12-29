"use client";

/**
 * Jedna podróż: wczytanie, zmiany i zapis na serwerze.
 *  - każda zmiana to funkcja (stara podróż → nowa), zapis po krótkiej przerwie w pisaniu,
 *  - przy konflikcie (ktoś inny zapisał w międzyczasie) bierzemy najnowszą wersję z serwera
 *    i nakładamy na nią niezapisane zmiany, więc nic nie ginie i nic nie jest nadpisane,
 *  - co 20 s (i po powrocie do karty) sprawdzamy, czy ktoś czegoś nie zmienił.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, errorMessage } from "@/hooks/api";
import type { Trip, TripMeta } from "@/types/trip";

type Updater = (t: Trip) => Trip;
type Loaded = { trip: Trip; meta: TripMeta };

export function useTrip(id: string) {
  const [state, setState] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<"idle" | "saving" | "error">("idle");
  const latest = useRef<Loaded | null>(null);
  const pending = useRef<Updater[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const inFlight = useRef(false);

  const set = (v: Loaded) => {
    latest.current = v;
    setState(v);
  };

  const load = useCallback(async () => {
    try {
      const data = await api<Loaded>(`/api/trips/${encodeURIComponent(id)}`);
      // Nie podmieniamy, gdy czekają niezapisane zmiany: zapis i tak to uzgodni.
      if (!pending.current.length && !inFlight.current) set(data);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError && e.status === 404 ? "Nie ma takiej podróży albo nie masz do niej dostępu." : errorMessage(e));
    }
  }, [id]);

  const flush = useCallback(async () => {
    if (inFlight.current || !pending.current.length || !latest.current) return;
    inFlight.current = true;
    setSaving("saving");
    const fns = pending.current.splice(0);
    let base = latest.current;
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const next = attempt === 0 ? base.trip : fns.reduce((t, f) => f(t), base.trip);
        try {
          const r = await api<{ trip: Trip; rev: number }>(`/api/trips/${encodeURIComponent(id)}`, {
            method: "PUT",
            json: { trip: next, baseRev: base.meta.rev },
          });
          // Zmiany zrobione w trakcie zapisu nakładamy na zapisaną wersję.
          const saved = { trip: pending.current.reduce((t, f) => f(t), r.trip), meta: { ...base.meta, rev: r.rev } };
          set(saved);
          setSaving("idle");
          return;
        } catch (e) {
          const current = e instanceof ApiError && e.status === 409 ? (e.data.current as Loaded | undefined) : undefined;
          if (!current) throw e;
          base = current;
          set({ trip: [...fns, ...pending.current].reduce((t, f) => f(t), current.trip), meta: current.meta });
        }
      }
      throw new Error("conflict");
    } catch {
      pending.current.unshift(...fns);
      setSaving("error");
    } finally {
      inFlight.current = false;
      if (pending.current.length) {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => void flush(), 3000);
      }
    }
  }, [id]);

  const update = useCallback(
    (fn: Updater) => {
      const cur = latest.current;
      if (!cur) return;
      set({ ...cur, trip: fn(cur.trip) });
      pending.current.push(fn);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 700);
    },
    [flush]
  );

  useEffect(() => {
    void load();
    const poll = setInterval(() => document.visibilityState === "visible" && void load(), 20_000);
    const onVis = () => document.visibilityState === "visible" && void load();
    const onLeave = () => void flush();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", onLeave);
    return () => {
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", onLeave);
      clearTimeout(timer.current);
      void flush();
    };
  }, [load, flush]);

  return { trip: state?.trip ?? null, meta: state?.meta ?? null, error, saving, update, reload: load, flush };
}
