"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { loadTrips, mergeTrips, saveTrips, TRIPS_BACKUP_KEY, TRIPS_KEY } from "@/lib/storage";
import { trips as normalizeTrips } from "@/lib/validate";
import type { Trip } from "@/types/trip";

/**
 * Lista podróży zapisywana w bazie danych (API /api/trips).
 *  - przy pierwszym uruchomieniu podróże z przeglądarki (localStorage) są przenoszone do bazy,
 *  - zmiany zapisują się automatycznie (z krótkim opóźnieniem), tylko zmienione podróże,
 *  - inne otwarte karty dostają powiadomienie i wczytują świeże dane,
 *  - gdy serwer z bazą nie odpowiada, aplikacja działa jak dawniej, na localStorage.
 */
export type StorageMode = "db" | "local";

const CHANNEL = "trippilot-trips";
const SAVE_DELAY = 400;

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { cache: "no-store", ...init, headers: { ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

async function fetchTrips(): Promise<Trip[]> {
  const data = await api<{ trips?: unknown }>("/api/trips");
  return normalizeTrips(data.trips ?? []);
}

export function useTrips(onSaveError: () => void, onNotice?: (msg: string) => void) {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<StorageMode>("db");
  const current = useRef<Trip[]>([]);
  current.current = trips;
  const synced = useRef(new Map<string, Trip>());
  const fromRemote = useRef(false);
  const failed = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const channel = useRef<BroadcastChannel | null>(null);
  const cb = useRef({ onSaveError, onNotice });
  cb.current = { onSaveError, onNotice };

  const remember = (list: Trip[]) => {
    synced.current = new Map(list.map((t) => [t.id, t]));
  };

  // Start: baza (z przeniesieniem danych z przeglądarki) albo localStorage, gdy serwer nie działa.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        let list = await fetchTrips();
        const local = loadTrips();
        const missing = local.filter((t) => !list.some((s) => s.id === t.id));
        if (missing.length) {
          await api("/api/trips", { method: "POST", body: JSON.stringify({ trips: missing }) });
          list = await fetchTrips();
          cb.current.onNotice?.(`Przeniesiono ${missing.length} ${missing.length === 1 ? "podróż" : "podróży"} z przeglądarki do bazy danych`);
        }
        if (local.length) {
          // Stara kopia zostaje pod innym kluczem na wszelki wypadek, ale nie jest już używana.
          try {
            localStorage.setItem(TRIPS_BACKUP_KEY, localStorage.getItem(TRIPS_KEY) ?? "[]");
            localStorage.removeItem(TRIPS_KEY);
          } catch {
            /* brak miejsca — bez znaczenia, dane są w bazie */
          }
        }
        if (!alive) return;
        remember(list);
        fromRemote.current = true;
        setTrips(list);
        setMode("db");
      } catch {
        if (!alive) return;
        setMode("local");
        setTrips(loadTrips());
        cb.current.onNotice?.("Baza danych nie odpowiada — zapisuję w przeglądarce");
      }
      if (alive) setReady(true);
    })();
    return () => {
      alive = false;
    };
  }, []);

  /** Wysyła do bazy tylko to, co się zmieniło od ostatniego zapisu. */
  const flush = useCallback(async (keepalive = false) => {
    clearTimeout(timer.current);
    const list = current.current;
    const changed = list.filter((t) => synced.current.get(t.id) !== t);
    const removed = [...synced.current.keys()].filter((id) => !list.some((t) => t.id === id));
    if (!changed.length && !removed.length) return;
    let ok = true;
    await Promise.all([
      ...changed.map((t) =>
        api(`/api/trips/${encodeURIComponent(t.id)}`, { method: "PUT", body: JSON.stringify(t), keepalive })
          .then(() => synced.current.set(t.id, t))
          .catch(() => (ok = false))
      ),
      ...removed.map((id) =>
        api(`/api/trips/${encodeURIComponent(id)}`, { method: "DELETE", keepalive })
          .then(() => synced.current.delete(id))
          .catch(() => (ok = false))
      ),
    ]);
    if (!ok && !failed.current) cb.current.onSaveError();
    failed.current = !ok;
    channel.current?.postMessage("changed");
  }, []);

  // Zapis po każdej zmianie.
  useEffect(() => {
    if (!ready) return;
    if (fromRemote.current) {
      fromRemote.current = false;
      return;
    }
    if (mode === "local") {
      const ok = saveTrips(trips);
      if (!ok && !failed.current) cb.current.onSaveError();
      failed.current = !ok;
      return;
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_DELAY);
  }, [trips, ready, mode, flush]);

  // Zamknięcie karty: dokończ zapis. Inne karty: wczytaj świeże dane po zmianie.
  useEffect(() => {
    if (mode !== "db") return;
    const onHide = () => void flush(true);
    window.addEventListener("pagehide", onHide);
    const bc = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL) : null;
    channel.current = bc;
    if (bc)
      bc.onmessage = () => {
        fetchTrips()
          .then((list) => {
            remember(list);
            fromRemote.current = true;
            setTrips(list);
          })
          .catch(() => {});
      };
    return () => {
      window.removeEventListener("pagehide", onHide);
      bc?.close();
      channel.current = null;
    };
  }, [mode, flush]);

  const update = useCallback((id: string, fn: (t: Trip) => Trip) => {
    setTrips((all) => all.map((t) => (t.id === id ? fn(t) : t)));
  }, []);

  const add = useCallback((t: Trip) => setTrips((all) => [t, ...all]), []);
  const remove = useCallback((id: string) => setTrips((all) => all.filter((t) => t.id !== id)), []);
  const importMany = useCallback((incoming: Trip[]) => setTrips((all) => mergeTrips(all, incoming)), []);

  return { trips, ready, mode, update, add, remove, importMany };
}

export type TripUpdater = (fn: (t: Trip) => Trip) => void;
