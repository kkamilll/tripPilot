"use client";

import { Loader2, RefreshCw } from "lucide-react";
import React, { useCallback, useEffect, useState } from "react";
import { AuthScreen } from "@/components/AuthScreen";
import { TripForm } from "@/components/TripForm";
import { TripList } from "@/components/TripList";
import { TripView } from "@/components/TripView";
import { Button } from "@/components/ui";
import { ToastProvider, useToast } from "@/components/ui/Toast";
import { useSession } from "@/hooks/useSession";
import { useTrips } from "@/hooks/useTrips";
import { refreshRates } from "@/lib/money";
import { DEFAULT_SETTINGS, downloadBackup, loadSettings, parseBackup, saveSettings } from "@/lib/storage";
import { LIMITS } from "@/lib/validate";
import type { AISettings, Trip, User } from "@/types/trip";

export default function Page() {
  return (
    <ToastProvider>
      <Root />
    </ToastProvider>
  );
}

function Spinner() {
  return (
    <div className="grid min-h-dvh place-items-center">
      <Loader2 className="size-6 animate-spin text-muted" />
    </div>
  );
}

function Root() {
  const session = useSession();
  const s = session.state;
  if (s.status === "loading") return <Spinner />;
  if (s.status === "error") return <ServerDown onRetry={session.check} />;
  if (s.status === "anon") return <AuthScreen onAuth={session.signedIn} />;
  return <App key={s.user.id} user={s.user} onLogout={session.logout} onUnauthorized={session.signedOut} />;
}

function ServerDown({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="grid min-h-dvh place-items-center px-4 text-center">
      <div>
        <p className="font-display text-xl font-semibold">Serwer nie odpowiada</p>
        <p className="mt-1 text-sm text-muted">Sprawdź, czy aplikacja jest uruchomiona (npm run dev), i spróbuj ponownie.</p>
        <Button className="mt-4" variant="primary" icon={<RefreshCw className="size-4" />} onClick={onRetry}>Spróbuj ponownie</Button>
      </div>
    </div>
  );
}

/** Wybrana podróż w adresie (#trip=…), żeby odświeżenie i przycisk Wstecz działały. */
const readHash = () => (typeof window === "undefined" ? null : new URLSearchParams(window.location.hash.slice(1)).get("trip"));

function App({ user, onLogout, onUnauthorized }: { user: User; onLogout: () => Promise<void>; onUnauthorized: () => void }) {
  const toast = useToast();
  const store = useTrips(user, {
    onSaveError: () => toast("⚠️ Nie udało się zapisać zmian. Sprawdź połączenie z serwerem i zrób kopię zapasową!"),
    onNotice: toast,
    onUnauthorized: () => {
      toast("Sesja wygasła. Zaloguj się ponownie.");
      onUnauthorized();
    },
  });
  const { trips, ready, loadError, update, add, remove, importMany, metaOf } = store;
  const [selected, setSelected] = useState<string | null>(null);
  const [form, setForm] = useState<"new" | "edit" | null>(null);
  const [settings, setSettings] = useState<AISettings>(DEFAULT_SETTINGS);
  const [, setRatesTick] = useState(0);

  useEffect(() => {
    setSettings(loadSettings());
    setSelected(readHash());
    // Po pobraniu kursów NBP przerysuj kwoty.
    refreshRates().then(() => setRatesTick((n) => n + 1));
    const onHash = () => setSelected(readHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const open = useCallback((id: string | null) => {
    setSelected(id);
    const hash = id ? `#trip=${encodeURIComponent(id)}` : "";
    if (window.location.hash !== hash) history.pushState(null, "", hash || window.location.pathname + window.location.search);
    window.scrollTo({ top: 0 });
  }, []);

  const trip = trips.find((t) => t.id === selected) ?? null;

  const updateSelected = useCallback((fn: (t: Trip) => Trip) => selected && update(selected, fn), [selected, update]);

  function importFile(file: File) {
    if (file.size > LIMITS.importBytes) return toast("Plik jest za duży (maks. 5 MB)");
    file
      .text()
      .then((txt) => {
        const r = parseBackup(txt);
        if (!r.ok) return toast(r.error);
        importMany(r.trips);
        toast(`Wczytano ${r.trips.length} ${r.trips.length === 1 ? "podróż" : "podróży"}${r.skipped ? `, pominięto ${r.skipped} uszkodzonych` : ""}`);
      })
      .catch(() => toast("Nie udało się odczytać pliku"));
  }

  function removeTrip(t: Trip) {
    const owner = metaOf(t.id).role === "owner";
    const question = owner
      ? `Usunąć „${t.title}” razem z planem, budżetem, dziennikiem i zdjęciami? Zniknie też u osób, które zaprosiłeś. Tego nie da się cofnąć.`
      : `Opuścić „${t.title}”? Podróż zniknie z Twojej listy, a właściciel będzie mógł zaprosić Cię ponownie.`;
    if (!window.confirm(question)) return;
    remove(t.id);
    open(null);
    toast(owner ? "Usunięto podróż" : "Opuściłeś podróż");
  }

  async function logout() {
    await store.flush();
    await onLogout();
  }

  if (loadError) return <ServerDown onRetry={store.reload} />;
  if (!ready) return <Spinner />;

  return (
    <>
      {trip ? (
        <TripView
          key={trip.id}
          trip={trip}
          meta={metaOf(trip.id)}
          user={user}
          update={updateSelected}
          refresh={store.refresh}
          settings={settings}
          onSettings={(s) => {
            setSettings(s);
            saveSettings(s);
          }}
          onBack={() => open(null)}
          onEdit={() => setForm("edit")}
          onDelete={() => removeTrip(trip)}
        />
      ) : (
        <TripList
          trips={trips}
          metaOf={metaOf}
          user={user}
          onOpen={open}
          onNew={() => setForm("new")}
          onExport={() => downloadBackup(trips)}
          onImport={importFile}
          onLogout={logout}
        />
      )}

      {form && (
        <TripForm
          trip={form === "edit" && trip ? trip : undefined}
          onClose={() => setForm(null)}
          onSave={(t) => {
            if (form === "edit") {
              update(t.id, () => t);
              toast("Zapisano zmiany");
            } else {
              add(t);
              open(t.id);
              toast(`Utworzono: ${t.title}`);
            }
            setForm(null);
          }}
        />
      )}
    </>
  );
}
