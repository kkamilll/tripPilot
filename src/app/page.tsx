"use client";

import { Loader2 } from "lucide-react";
import React, { useCallback, useEffect, useState } from "react";
import { TripForm } from "@/components/TripForm";
import { TripList } from "@/components/TripList";
import { TripView } from "@/components/TripView";
import { ToastProvider, useToast } from "@/components/ui/Toast";
import { useTrips } from "@/hooks/useTrips";
import { refreshRates } from "@/lib/money";
import { DEFAULT_SETTINGS, downloadBackup, loadSettings, parseBackup, saveSettings } from "@/lib/storage";
import { LIMITS } from "@/lib/validate";
import type { AISettings, Trip } from "@/types/trip";

export default function Page() {
  return (
    <ToastProvider>
      <App />
    </ToastProvider>
  );
}

/** Wybrana podróż w adresie (#trip=…), żeby odświeżenie i przycisk Wstecz działały. */
const readHash = () => (typeof window === "undefined" ? null : new URLSearchParams(window.location.hash.slice(1)).get("trip"));

function App() {
  const toast = useToast();
  const { trips, ready, update, add, remove, importMany } = useTrips(() => toast("⚠️ Nie udało się zapisać zmian. Sprawdź, czy serwer działa, i zrób kopię zapasową!"), toast);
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
    if (!window.confirm(`Usunąć „${t.title}” razem z planem, budżetem i notatkami? Tego nie da się cofnąć.`)) return;
    remove(t.id);
    open(null);
    toast("Usunięto podróż");
  }

  if (!ready) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <Loader2 className="size-6 animate-spin text-muted" />
      </div>
    );
  }

  return (
    <>
      {trip ? (
        <TripView
          key={trip.id}
          trip={trip}
          update={updateSelected}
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
        <TripList trips={trips} onOpen={open} onNew={() => setForm("new")} onExport={() => downloadBackup(trips)} onImport={importFile} />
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
