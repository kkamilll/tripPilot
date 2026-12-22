"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { loadTrips, mergeTrips, TRIPS_BACKUP_KEY, TRIPS_KEY } from "@/lib/storage";
import { trip as normalizeTrip, trips as normalizeTrips } from "@/lib/validate";
import type { Trip, TripMeta, User } from "@/types/trip";

/**
 * Podróże zalogowanego użytkownika zapisywane w bazie (API /api/trips).
 *  - przy pierwszym uruchomieniu podróże z przeglądarki (localStorage, stara wersja) trafiają na konto,
 *  - zmiany zapisują się automatycznie (z krótkim opóźnieniem), tylko zmienione podróże,
 *  - każda podróż ma numer wersji: gdy współpracownik zmienił ją w międzyczasie, serwer odrzuca zapis,
 *    a aplikacja wczytuje jego wersję zamiast po cichu ją nadpisać,
 *  - zmiany innych osób (i innych kart) są pobierane po powrocie do karty i co kilkanaście sekund.
 */
const CHANNEL = "trippilot-trips";
const SAVE_DELAY = 400;
const POLL_MS = 15_000;

class ApiError extends Error {
  constructor(public status: number, public data: Record<string, unknown>) {
    super(typeof data.error === "string" ? data.error : `HTTP ${status}`);
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    cache: "no-store",
    ...init,
    headers: { ...(typeof init?.body === "string" ? { "Content-Type": "application/json" } : {}), ...init?.headers },
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new ApiError(res.status, data);
  return data as T;
}

export const apiErrorMessage = (e: unknown, fallback = "Coś poszło nie tak") => (e instanceof Error && e.message && !e.message.startsWith("HTTP") ? e.message : fallback);

interface Listing {
  trips: Trip[];
  meta: Record<string, TripMeta>;
}

async function fetchTrips(): Promise<Listing> {
  const data = await api<{ trips?: unknown; meta?: Record<string, TripMeta> }>("/api/trips");
  return { trips: normalizeTrips(data.trips ?? []), meta: data.meta ?? {} };
}

export function useTrips(
  user: User,
  { onSaveError, onNotice, onUnauthorized }: { onSaveError: () => void; onNotice: (msg: string) => void; onUnauthorized: () => void }
) {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [meta, setMeta] = useState<Record<string, TripMeta>>({});
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const current = useRef<Trip[]>([]);
  current.current = trips;
  const metaRef = useRef(meta);
  metaRef.current = meta;
  /** Ostatnia wersja każdej podróży, którą baza na pewno ma. */
  const synced = useRef(new Map<string, Trip>());
  const revs = useRef(new Map<string, number>());
  const failed = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const channel = useRef<BroadcastChannel | null>(null);
  const cb = useRef({ onSaveError, onNotice, onUnauthorized });
  cb.current = { onSaveError, onNotice, onUnauthorized };

  const handleAuth = (e: unknown) => {
    if (e instanceof ApiError && e.status === 401) cb.current.onUnauthorized();
  };

  /**
   * Wczytuje stan z bazy. Podróż z niezapisanymi zmianami zostaje lokalna (jej zapis sam wykryje
   * ewentualny konflikt). Pozostałe bierzemy z bazy, jeśli mają tam nowszą wersję.
   */
  const applyListing = useCallback((l: Listing) => {
    const remote = new Map(l.trips.map((t) => [t.id, t]));
    const next: Trip[] = [];
    for (const t of current.current) {
      const pending = synced.current.get(t.id) !== t;
      const r = remote.get(t.id);
      remote.delete(t.id);
      if (r) {
        const rev = l.meta[t.id]?.rev ?? 0;
        if (pending || rev <= (revs.current.get(t.id) ?? 0)) next.push(t);
        else {
          next.push(r);
          synced.current.set(r.id, r);
          revs.current.set(r.id, rev);
        }
      } else if (pending && !synced.current.has(t.id)) {
        next.push(t); // nowa, jeszcze niezapisana
      } else {
        // zniknęła z bazy: właściciel ją usunął albo usunięto nas z podróży
        synced.current.delete(t.id);
        revs.current.delete(t.id);
      }
    }
    for (const r of remote.values()) {
      next.push(r);
      synced.current.set(r.id, r);
      revs.current.set(r.id, l.meta[r.id]?.rev ?? 0);
    }
    setMeta(l.meta);
    setTrips(next);
  }, []);

  /** Odświeżenie z bazy — w tej samej kolejce co zapisy, więc nie mija się z nimi. */
  const refresh = useCallback(() => {
    const run = async () => {
      try {
        applyListing(await fetchTrips());
      } catch (e) {
        handleAuth(e);
      }
    };
    queue.current = queue.current.then(run, run);
    return queue.current;
  }, [applyListing]);

  // Start: pobranie podróży z konta (z przeniesieniem starych danych z przeglądarki).
  const load = useCallback(async () => {
    setLoadError(false);
    try {
      let listing = await fetchTrips();
      const local = loadTrips();
      const missing = local.filter((t) => !listing.trips.some((s) => s.id === t.id));
      if (missing.length) {
        await api("/api/trips", { method: "POST", body: JSON.stringify({ trips: missing }) });
        listing = await fetchTrips();
        cb.current.onNotice(`Przeniesiono ${missing.length} ${missing.length === 1 ? "podróż" : "podróży"} z przeglądarki na Twoje konto`);
      }
      if (local.length) {
        try {
          localStorage.setItem(TRIPS_BACKUP_KEY, localStorage.getItem(TRIPS_KEY) ?? "[]");
          localStorage.removeItem(TRIPS_KEY);
        } catch {
          /* brak miejsca — bez znaczenia, dane są w bazie */
        }
      }
      synced.current = new Map(listing.trips.map((t) => [t.id, t]));
      revs.current = new Map(Object.entries(listing.meta).map(([id, m]) => [id, m.rev]));
      setMeta(listing.meta);
      setTrips(listing.trips);
      setReady(true);
    } catch (e) {
      handleAuth(e);
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, user.id]);

  /** Wysyła do bazy tylko to, co się zmieniło od ostatniego zapisu. Zapisy idą po kolei. */
  const flush = useCallback((keepalive = false) => {
    clearTimeout(timer.current);
    const run = async () => {
      const list = current.current;
      const changed = list.filter((t) => synced.current.get(t.id) !== t);
      const removed = [...synced.current.keys()].filter((id) => !list.some((t) => t.id === id));
      if (!changed.length && !removed.length) return;
      let ok = true;
      let notified = false;
      await Promise.all([
        ...changed.map(async (t) => {
          try {
            const r = await api<{ rev: number }>(`/api/trips/${encodeURIComponent(t.id)}`, {
              method: "PUT",
              body: JSON.stringify({ trip: t, baseRev: revs.current.get(t.id) }),
              keepalive,
            });
            synced.current.set(t.id, t);
            revs.current.set(t.id, r.rev);
            setMeta((m) => ({ ...m, [t.id]: m[t.id] ? { ...m[t.id], rev: r.rev } : { role: "owner", owner: { id: user.id, name: user.name }, members: [], invite: null, rev: r.rev } }));
          } catch (e) {
            if (e instanceof ApiError && e.status === 409 && e.data.current) {
              // Ktoś inny zapisał wcześniej: bierzemy jego wersję.
              const cur = e.data.current as { trip: unknown; meta: TripMeta };
              const fresh = normalizeTrip(cur.trip);
              if (fresh) {
                synced.current.set(fresh.id, fresh);
                revs.current.set(fresh.id, cur.meta.rev);
                setMeta((m) => ({ ...m, [fresh.id]: cur.meta }));
                setTrips((all) => all.map((x) => (x.id === fresh.id ? fresh : x)));
                if (!notified) cb.current.onNotice(`„${fresh.title}” zmienił w międzyczasie ktoś inny. Wczytano najnowszą wersję, sprawdź i powtórz ostatnią zmianę.`);
                notified = true;
              }
              return;
            }
            if (e instanceof ApiError && e.status === 403) {
              // Odebrano nam dostęp: podróż znika z listy.
              synced.current.delete(t.id);
              setTrips((all) => all.filter((x) => x.id !== t.id));
              cb.current.onNotice(`Nie masz już dostępu do „${t.title}”`);
              return;
            }
            handleAuth(e);
            ok = false;
          }
        }),
        ...removed.map((id) =>
          api(`/api/trips/${encodeURIComponent(id)}`, { method: "DELETE", keepalive })
            .then(() => {
              synced.current.delete(id);
              revs.current.delete(id);
            })
            .catch((e) => {
              handleAuth(e);
              ok = false;
            })
        ),
      ]);
      if (!ok && !failed.current) cb.current.onSaveError();
      failed.current = !ok;
      channel.current?.postMessage("changed");
    };
    queue.current = queue.current.then(run, run);
    return queue.current;
  }, [user.id, user.name]);

  // Zapis po każdej zmianie (z opóźnieniem, żeby pisanie nie wysyłało setek zapytań).
  useEffect(() => {
    if (!ready) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_DELAY);
  }, [trips, ready, flush]);

  // Zamknięcie karty: dokończ zapis. Powrót do karty, inne karty i współpracownicy: wczytaj świeże dane.
  useEffect(() => {
    if (!ready) return;
    const onHide = () => void flush(true);
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVisible);
    const bc = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL) : null;
    channel.current = bc;
    if (bc) bc.onmessage = () => void refresh();
    const poll = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      // Odpytujemy bazę tylko, gdy ktoś poza nami ma (albo może zaraz dostać, bo link jest aktywny)
      // dostęp do którejś podróży.
      const shared = Object.values(metaRef.current).some((m) => m.role === "member" || m.members.length > 0 || !!m.invite);
      if (shared) void flush().then(refresh);
    }, POLL_MS);
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(poll);
      bc?.close();
      channel.current = null;
    };
  }, [ready, flush, refresh]);

  const update = useCallback((id: string, fn: (t: Trip) => Trip) => {
    setTrips((all) => all.map((t) => (t.id === id ? fn(t) : t)));
  }, []);

  const add = useCallback((t: Trip) => setTrips((all) => [t, ...all]), []);
  const remove = useCallback((id: string) => setTrips((all) => all.filter((t) => t.id !== id)), []);
  const importMany = useCallback((incoming: Trip[]) => setTrips((all) => mergeTrips(all, incoming)), []);

  /** Informacje o dostępie; nowa, jeszcze niezapisana podróż należy do nas. */
  const metaOf = useCallback(
    (id: string): TripMeta => meta[id] ?? { role: "owner", owner: { id: user.id, name: user.name }, members: [], invite: null, rev: 0 },
    [meta, user.id, user.name]
  );

  return { trips, meta, metaOf, ready, loadError, reload: load, refresh, flush, update, add, remove, importMany };
}

export type TripUpdater = (fn: (t: Trip) => Trip) => void;
