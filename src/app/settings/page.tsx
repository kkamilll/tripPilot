"use client";

import { CheckCircle2, ExternalLink, KeyRound, Loader2, LogOut, Sparkles, Trash2, UserRound } from "lucide-react";
import React, { useEffect, useState } from "react";
import { AppShell, useUser } from "@/components/AppShell";
import { Button, Card, Field } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { api, errorMessage } from "@/hooks/api";

export default function Page() {
  return (
    <AppShell>
      <Settings />
    </AppShell>
  );
}

function Section({ icon, title, children, id }: { icon: React.ReactNode; title: string; children: React.ReactNode; id?: string }) {
  return (
    <Card className="p-5" id={id}>
      <h2 className="mb-4 flex items-center gap-2 font-display text-lg font-semibold">
        {icon} {title}
      </h2>
      {children}
    </Card>
  );
}

function Settings() {
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <h1 className="font-display text-3xl font-semibold">Ustawienia</h1>
      <AiSection />
      <Profile />
      <Password />
      <DangerZone />
    </div>
  );
}

type AiInfo = { configured: boolean; source: "env" | "settings" | null; hint: string | null; canEdit: boolean };

function AiSection() {
  const toast = useToast();
  const [info, setInfo] = useState<AiInfo | null>(null);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api<AiInfo>("/api/settings/ai").then(setInfo, (e) => setError(errorMessage(e)));
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const r = await api<Omit<AiInfo, "canEdit">>("/api/settings/ai", { method: "PUT", json: { key } });
      setInfo((i) => ({ ...r, canEdit: i?.canEdit ?? true }));
      setKey("");
      toast("Klucz działa. AI jest włączone.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm("Wyłączyć AI na tym serwerze? Plany zostaną, ale nie da się układać nowych z AI.")) return;
    try {
      const r = await api<Omit<AiInfo, "canEdit">>("/api/settings/ai", { method: "DELETE" });
      setInfo((i) => ({ ...r, canEdit: i?.canEdit ?? true }));
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <Section id="ai" icon={<Sparkles className="size-5 text-ai" />} title="Plany od AI (Google Gemini)">
      {!info ? (
        <Loader2 className="size-5 animate-spin text-muted" />
      ) : (
        <div className="space-y-4">
          {info.configured ? (
            <p className="flex items-center gap-2 text-sm text-ok">
              <CheckCircle2 className="size-4" /> AI działa (klucz {info.hint}){info.source === "env" ? ", ustawiony w zmiennej GEMINI_API_KEY na serwerze" : ""}.
            </p>
          ) : (
            <p className="text-sm text-muted">AI jest wyłączone. Bez niego plan układasz ręcznie.</p>
          )}

          {!info.canEdit ? (
            <p className="text-sm text-muted">Klucz ustawia administrator serwera (osoba, która założyła tu pierwsze konto).</p>
          ) : info.source === "env" ? null : (
            <>
              <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-2">
                <li>
                  Otwórz{" "}
                  <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 font-medium text-brand-ink hover:underline">
                    Google AI Studio <ExternalLink className="size-3" />
                  </a>{" "}
                  i zaloguj się kontem Google.
                </li>
                <li>Kliknij „Create API key” (darmowy plan wystarcza do planowania podróży).</li>
                <li>Skopiuj klucz i wklej go poniżej.</li>
              </ol>
              <form onSubmit={save} className="flex flex-wrap items-end gap-2">
                <Field label={info.configured ? "Nowy klucz" : "Klucz Gemini"} className="min-w-64 flex-1" hint="Klucz zostaje na tym serwerze. Nie trafia do przeglądarek innych osób.">
                  <input className="field font-mono" type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="AIza…" autoComplete="off" spellCheck={false} />
                </Field>
                <Button type="submit" variant="ai" disabled={busy || key.trim().length < 20} icon={busy ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}>
                  Sprawdź i zapisz
                </Button>
              </form>
              {info.configured && (
                <Button size="sm" variant="danger" onClick={() => void remove()}>Wyłącz AI</Button>
              )}
            </>
          )}
          {error && <p role="alert" className="rounded-xl bg-bad/10 px-3 py-2 text-sm text-bad">{error}</p>}
        </div>
      )}
    </Section>
  );
}

function Profile() {
  const { user, setUser } = useUser();
  const toast = useToast();
  const [name, setName] = useState(user.name);
  const [busy, setBusy] = useState(false);
  return (
    <Section icon={<UserRound className="size-5 text-muted" />} title="Konto">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            const r = await api<{ user: typeof user }>("/api/auth/account", { method: "PATCH", json: { name } });
            setUser(r.user);
            toast("Zapisano imię");
          } catch (err) {
            toast(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Imię (widzą je osoby we wspólnych podróżach)" className="min-w-56 flex-1">
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required />
        </Field>
        <Button type="submit" disabled={busy || !name.trim() || name.trim() === user.name}>Zapisz</Button>
      </form>
      <p className="mt-3 text-sm text-muted">E-mail: {user.email}</p>
    </Section>
  );
}

function Password() {
  const toast = useToast();
  const [f, setF] = useState({ current: "", next: "", repeat: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Section icon={<KeyRound className="size-5 text-muted" />} title="Hasło i urządzenia">
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setError("");
          if (f.next !== f.repeat) return setError("Nowe hasła się różnią");
          setBusy(true);
          try {
            await api("/api/auth/account", { method: "PATCH", json: { currentPassword: f.current, newPassword: f.next } });
            setF({ current: "", next: "", repeat: "" });
            toast("Hasło zmienione. Inne urządzenia zostały wylogowane.");
          } catch (err) {
            setError(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Obecne hasło">
          <input className="field" type="password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} autoComplete="current-password" required />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nowe hasło" hint="Co najmniej 8 znaków">
            <input className="field" type="password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} autoComplete="new-password" minLength={8} maxLength={200} required />
          </Field>
          <Field label="Powtórz nowe hasło">
            <input className="field" type="password" value={f.repeat} onChange={(e) => setF({ ...f, repeat: e.target.value })} autoComplete="new-password" required />
          </Field>
        </div>
        {error && <p role="alert" className="rounded-xl bg-bad/10 px-3 py-2 text-sm text-bad">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" disabled={busy}>Zmień hasło</Button>
          <Button
            icon={<LogOut className="size-4" />}
            onClick={async () => {
              try {
                await api("/api/auth/logout-all", { method: "POST" });
                toast("Wylogowano wszystkie inne urządzenia");
              } catch (err) {
                toast(errorMessage(err));
              }
            }}
          >
            Wyloguj inne urządzenia
          </Button>
        </div>
      </form>
    </Section>
  );
}

function DangerZone() {
  const [password, setPassword] = useState("");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Section icon={<Trash2 className="size-5 text-bad" />} title="Usuń konto">
      {!open ? (
        <Button variant="danger" onClick={() => setOpen(true)}>Chcę usunąć konto</Button>
      ) : (
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!window.confirm("Na pewno? Tego nie da się cofnąć.")) return;
            setBusy(true);
            setError("");
            try {
              await api("/api/auth/account", { method: "DELETE", json: { password } });
              window.location.href = "/";
            } catch (err) {
              setError(errorMessage(err));
              setBusy(false);
            }
          }}
        >
          <p className="text-sm text-ink-2">
            Znikną Twoje podróże (także dla osób, które do nich dołączyły), cały pamiętnik i zdjęcia. Z cudzych podróży zostaniesz wypisany.
          </p>
          <Field label="Potwierdź hasłem">
            <input className="field" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          </Field>
          {error && <p role="alert" className="rounded-xl bg-bad/10 px-3 py-2 text-sm text-bad">{error}</p>}
          <div className="flex gap-2">
            <Button onClick={() => setOpen(false)}>Anuluj</Button>
            <Button type="submit" variant="danger" disabled={busy}>Usuń konto na zawsze</Button>
          </div>
        </form>
      )}
    </Section>
  );
}
