"use client";

import { Copy, Crown, Link2, Link2Off, LogOut, RefreshCw, UserMinus } from "lucide-react";
import React, { useEffect, useState } from "react";
import { Button, IconButton, Modal } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { api, apiErrorMessage } from "@/hooks/useTrips";
import type { Trip, TripMeta, User } from "@/types/trip";

/** Kto ma dostęp do podróży + link z zaproszeniem (tylko właściciel). */
export function ShareModal({
  trip,
  meta,
  user,
  refresh,
  onLeave,
  onClose,
}: {
  trip: Trip;
  meta: TripMeta;
  user: User;
  refresh: () => Promise<void>;
  onLeave: () => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  const owner = meta.role === "owner";
  const link = meta.invite ? `${origin}/invite/${meta.invite}` : "";
  const localOnly = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin);
  const base = `/api/trips/${encodeURIComponent(trip.id)}`;

  async function run(fn: () => Promise<unknown>, done?: string) {
    setBusy(true);
    try {
      await fn();
      await refresh();
      if (done) toast(done);
    } catch (e) {
      toast(apiErrorMessage(e, "Nie udało się. Sprawdź połączenie."));
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast("Skopiowano link z zaproszeniem");
    } catch {
      toast("Nie udało się skopiować, zaznacz link ręcznie");
    }
  }

  const people = [{ ...meta.owner, isOwner: true }, ...meta.members.map((m) => ({ ...m, isOwner: false }))];

  return (
    <Modal title="Wspólna podróż" onClose={onClose} footer={<Button onClick={onClose}>Zamknij</Button>}>
      <div className="space-y-5">
        <section>
          <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">Osoby ({people.length})</h3>
          <ul className="divide-y divide-line rounded-2xl border border-line">
            {people.map((p) => (
              <li key={p.id || "owner"} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-soft text-sm font-semibold text-brand-ink">{p.name.slice(0, 1).toUpperCase()}</span>
                  <span className="min-w-0 truncate text-sm font-medium text-ink">
                    {p.name}
                    {p.id === user.id && <span className="font-normal text-muted"> (Ty)</span>}
                  </span>
                  {p.isOwner && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-warn"><Crown className="size-3.5" /> właściciel</span>
                  )}
                </span>
                {owner && !p.isOwner && (
                  <IconButton
                    label={`Usuń ${p.name} z podróży`}
                    disabled={busy}
                    className="hover:text-bad"
                    onClick={() => window.confirm(`Usunąć ${p.name} z podróży „${trip.title}”?`) && run(() => api(`${base}/members/${encodeURIComponent(p.id)}`, { method: "DELETE" }), meta.invite ? `Usunięto: ${p.name}. Link z zaproszeniem zmieniono, stary już nie działa.` : `Usunięto: ${p.name}`)}
                  >
                    <UserMinus className="size-4" />
                  </IconButton>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted">Wszyscy mogą edytować plan, budżet, notatki i dziennik. Usunąć podróż i zapraszać może tylko właściciel.</p>
        </section>

        {owner ? (
          <section>
            <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">Zaproszenie</h3>
            {meta.invite ? (
              <>
                <div className="flex gap-2">
                  <input className="field font-mono text-xs" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Link z zaproszeniem" />
                  <Button variant="primary" icon={<Copy className="size-4" />} onClick={copy}>Kopiuj</Button>
                </div>
                <p className="mt-2 text-xs text-muted">Każdy, kto ma ten link i założy konto, dołączy do podróży. Wyślij go tylko zaufanym osobom.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" icon={<RefreshCw className="size-3.5" />} disabled={busy} onClick={() => run(() => api(`${base}/invite`, { method: "POST" }), "Utworzono nowy link, stary już nie działa")}>
                    Nowy link
                  </Button>
                  <Button size="sm" variant="danger" icon={<Link2Off className="size-3.5" />} disabled={busy} onClick={() => run(() => api(`${base}/invite`, { method: "DELETE" }), "Link wyłączony")}>
                    Wyłącz link
                  </Button>
                </div>
              </>
            ) : (
              <Button variant="primary" icon={<Link2 className="size-4" />} disabled={busy} onClick={() => run(() => api(`${base}/invite`, { method: "POST" }), "Utworzono link z zaproszeniem")}>
                Utwórz link z zaproszeniem
              </Button>
            )}
            {localOnly && (
              <p className="mt-3 rounded-xl bg-warn/10 px-3 py-2 text-xs text-warn">
                Aplikacja działa teraz tylko na tym komputerze (localhost), więc link nie otworzy się u znajomych. Żeby mogli dołączyć, uruchom ją w sieci: instrukcja w README, sekcja „Wspólne podróże”.
              </p>
            )}
          </section>
        ) : (
          <section>
            <Button variant="danger" icon={<LogOut className="size-4" />} onClick={onLeave}>Opuść podróż</Button>
          </section>
        )}
      </div>
    </Modal>
  );
}
