"use client";

import { Compass, Loader2, TrainFront } from "lucide-react";
import Link from "next/link";
import React, { useState } from "react";
import { Button, Field, Segmented } from "@/components/ui";
import type { User } from "@/types/trip";

type Mode = "login" | "register";

/** Logowanie i zakładanie konta. `intro` pozwala pokazać np. podgląd zaproszenia nad formularzem. */
export function AuthScreen({ onAuth, intro, initialMode = "login" }: { onAuth: (u: User) => void; intro?: React.ReactNode; initialMode?: Mode }) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (mode === "register" && f.password.length < 8) return setError("Hasło musi mieć co najmniej 8 znaków");
    setBusy(true);
    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify(mode === "login" ? { email: f.email, password: f.password } : f),
      });
      const data = (await res.json().catch(() => ({}))) as { user?: User; error?: string };
      if (!res.ok || !data.user) return setError(data.error || "Nie udało się. Spróbuj ponownie.");
      onAuth(data.user);
    } catch {
      setError("Brak połączenia z serwerem");
    } finally {
      setBusy(false);
    }
  }

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <div className="mx-auto grid min-h-dvh max-w-5xl items-center gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[1.1fr_1fr]">
      <div>
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl bg-brand text-on-brand"><Compass className="size-5" /></span>
          <span className="font-display text-xl font-semibold">TripPilot</span>
        </div>
        {intro ?? (
          <>
            <h1 className="mt-8 font-display text-4xl font-semibold leading-tight sm:text-5xl">Zaplanuj, przeżyj, zapamiętaj.</h1>
            <p className="mt-4 max-w-md text-base text-muted">
              Plan dnia z prawdziwymi miejscami, budżet, mapa i pakowanie przed wyjazdem. Dziennik ze zdjęciami po powrocie. Zaproś znajomych, żeby planowali razem z Tobą.
            </p>
            <div className="mt-6 grid max-w-md grid-cols-3 gap-2 text-sm">
              {[
                ["🗺️", "Planuj"],
                ["👥", "Razem"],
                ["📔", "Wspominaj"],
              ].map(([e, t]) => (
                <div key={t} className="rounded-2xl bg-sunken p-3 text-center">
                  <div className="text-xl">{e}</div>
                  <p className="mt-1 font-medium text-ink-2">{t}</p>
                </div>
              ))}
            </div>
          </>
        )}
        <Link href="/dworzec" className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-brand-ink hover:underline">
          <TrainFront className="size-4" /> Jak dojść na peron? Nawigacja po dworcu bez logowania
        </Link>
      </div>

      <form onSubmit={submit} className="rounded-3xl border border-line bg-panel p-6 shadow-sm sm:p-8">
        <Segmented
          value={mode}
          onChange={(m) => {
            setMode(m);
            setError("");
          }}
          options={[
            { value: "login" as const, label: "Logowanie" },
            { value: "register" as const, label: "Nowe konto" },
          ]}
        />
        <div className="mt-5 space-y-3">
          {mode === "register" && (
            <Field label="Imię">
              <input className="field" value={f.name} onChange={set("name")} autoComplete="name" maxLength={60} required />
            </Field>
          )}
          <Field label="E-mail">
            <input className="field" type="email" value={f.email} onChange={set("email")} autoComplete="email" maxLength={254} required />
          </Field>
          <Field label="Hasło" hint={mode === "register" ? "Co najmniej 8 znaków" : undefined}>
            <input
              className="field"
              type="password"
              value={f.password}
              onChange={set("password")}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              minLength={mode === "register" ? 8 : undefined}
              maxLength={200}
              required
            />
          </Field>
        </div>
        {error && <p role="alert" className="mt-3 rounded-xl bg-bad/10 px-3 py-2 text-sm text-bad">{error}</p>}
        <Button type="submit" variant="primary" className="mt-5 w-full" disabled={busy} icon={busy ? <Loader2 className="size-4 animate-spin" /> : undefined}>
          {mode === "login" ? "Zaloguj się" : "Załóż konto"}
        </Button>
      </form>
    </div>
  );
}
