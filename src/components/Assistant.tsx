"use client";

import { Bot, Check, Eraser, KeyRound, Loader2, SendHorizontal, Settings2, Sparkles, X } from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import { Button, cx, Field, IconButton, Modal } from "@/components/ui";
import { RichText } from "@/components/ui/RichText";
import { useToast } from "@/components/ui/Toast";
import type { TripUpdater } from "@/hooks/useTrips";
import { aiEnabled, providerName } from "@/lib/api/llm";
import { applyAction, ask, QUICK_PROMPTS } from "@/lib/assistant";
import { DEFAULT_MODELS } from "@/lib/storage";
import { LIMITS } from "@/lib/validate";
import { uid } from "@/lib/util";
import type { AIProvider, AISettings, BotAction, ChatMessage, Trip } from "@/types/trip";

// Poza komponentem: ponowne otwarcie panelu nie może wysłać tej samej prośby drugi raz.
let lastHandledNonce = 0;

export interface PendingPrompt {
  tripId: string;
  text: string;
  nonce: number;
}

export function Assistant({
  trip,
  update,
  settings,
  onSettings,
  pending,
  onClose,
}: {
  trip: Trip;
  update: TripUpdater;
  settings: AISettings;
  onSettings: (s: AISettings) => void;
  pending: PendingPrompt | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const tripRef = useRef(trip);
  tripRef.current = trip;

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [trip.chatHistory.length, busy]);

  async function send(textRaw: string) {
    const text = textRaw.trim().slice(0, 2000);
    if (!text || busy) return;
    const userMsg: ChatMessage = { id: uid("msg"), role: "user", content: text, timestamp: new Date().toISOString() };
    const append = (m: ChatMessage) => update((t) => ({ ...t, chatHistory: [...t.chatHistory, m].slice(-LIMITS.chatHistory) }));
    append(userMsg);
    setInput("");
    setBusy(true);
    try {
      const reply = await ask(tripRef.current, text, settings);
      append({ id: uid("msg"), role: "assistant", content: reply.content, timestamp: new Date().toISOString(), ...(reply.actions?.length ? { actions: reply.actions } : {}) });
    } catch {
      append({ id: uid("msg"), role: "assistant", content: "Coś poszło nie tak. Spróbuj jeszcze raz.", timestamp: new Date().toISOString() });
    } finally {
      setBusy(false);
    }
  }

  // Prośby z innych miejsc aplikacji (np. „Zaplanuj dzień 2” w zakładce Plan).
  useEffect(() => {
    if (pending && pending.tripId === trip.id && lastHandledNonce !== pending.nonce && !busy) {
      lastHandledNonce = pending.nonce;
      send(pending.text);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, busy]);

  function run(msgId: string, action: BotAction) {
    const { message } = applyAction(trip, action);
    update((t) => ({
      ...applyAction(t, action).trip,
      chatHistory: t.chatHistory.map((m) => (m.id === msgId ? { ...m, actions: m.actions?.map((a) => (a.id === action.id ? { ...a, applied: true } : a)) } : m)),
    }));
    toast(message);
  }

  const live = aiEnabled(settings);

  return (
    <div className="flex h-full flex-col bg-panel">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <span className="grid size-9 place-items-center rounded-xl bg-ai-soft text-ai"><Sparkles className="size-4" /></span>
        <div className="min-w-0 flex-1">
          <p className="font-display font-semibold leading-tight">Asystent</p>
          <p className="truncate text-[11px] text-muted">{live ? `${providerName(settings)} · ${settings.model}` : "Tryb offline: bez klucza, za darmo"}</p>
        </div>
        {trip.chatHistory.length > 0 && (
          <IconButton label="Wyczyść rozmowę" onClick={() => window.confirm("Wyczyścić rozmowę z asystentem?") && update((t) => ({ ...t, chatHistory: [] }))}>
            <Eraser className="size-4" />
          </IconButton>
        )}
        <IconButton label="Ustawienia asystenta" onClick={() => setShowSettings(true)}><Settings2 className="size-4" /></IconButton>
        <IconButton label="Zamknij asystenta" onClick={onClose}><X className="size-4" /></IconButton>
      </header>

      <div ref={scroller} className="scroll-thin flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {trip.chatHistory.length === 0 && (
          <div className="rounded-2xl bg-sunken p-4 text-sm text-ink-2">
            <Bot className="mb-2 size-5 text-ai" />
            Cześć! Ułożę plan dnia z prawdziwymi miejscami, policzę budżet, przygotuję listę pakowania albo sprawdzę, czego brakuje. Wybierz coś poniżej albo napisz po swojemu.
          </div>
        )}
        {trip.chatHistory.map((m) => (
          <div key={m.id} className={cx("flex", m.role === "user" ? "justify-end" : "justify-start")}>
            <div className={cx("max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed", m.role === "user" ? "rounded-br-md bg-brand text-on-brand" : "rounded-bl-md bg-sunken text-ink-2")}>
              {m.role === "user" ? <p className="whitespace-pre-wrap">{m.content}</p> : <RichText text={m.content} />}
              {m.actions && m.actions.length > 0 && (
                <div className="mt-3 flex flex-col gap-1.5">
                  {m.actions.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      disabled={a.applied}
                      onClick={() => run(m.id, a)}
                      className={cx(
                        "flex items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold transition",
                        a.applied ? "bg-ok/12 text-ok" : "bg-ai text-white hover:brightness-110"
                      )}
                    >
                      {a.applied ? <Check className="size-3.5 shrink-0" /> : <Sparkles className="size-3.5 shrink-0" />}
                      <span className="min-w-0">{a.applied ? `Gotowe: ${a.label}` : a.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex items-center gap-2 text-xs text-muted">
            <Loader2 className="size-3.5 animate-spin" /> {live ? `${providerName(settings)} myśli…` : "Szukam propozycji…"}
          </div>
        )}
      </div>

      <div className="border-t border-line p-3">
        <div className="no-scrollbar mb-2 flex gap-1.5 overflow-x-auto">
          {QUICK_PROMPTS.map((q) => (
            <button key={q.label} type="button" disabled={busy} onClick={() => send(q.prompt)} className="shrink-0 rounded-full bg-ai-soft px-3 py-1 text-xs font-medium text-ai hover:brightness-95 disabled:opacity-50">
              {q.label}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
          className="flex items-end gap-2"
        >
          <textarea
            className="field max-h-32 min-h-[42px] resize-none"
            rows={1}
            value={input}
            maxLength={2000}
            placeholder="Napisz, np. „Zaplanuj dzień 2”"
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
          />
          <button type="submit" disabled={busy || !input.trim()} className="grid size-[42px] shrink-0 place-items-center rounded-xl bg-ai text-white disabled:opacity-40" aria-label="Wyślij">
            <SendHorizontal className="size-4" />
          </button>
        </form>
      </div>

      {showSettings && <SettingsModal settings={settings} onClose={() => setShowSettings(false)} onSave={(s) => { onSettings(s); setShowSettings(false); toast(aiEnabled(s) ? `Włączono ${providerName(s)}` : "Tryb offline"); }} />}
    </div>
  );
}

export function SettingsModal({ settings, onSave, onClose }: { settings: AISettings; onSave: (s: AISettings) => void; onClose: () => void }) {
  const [s, setS] = useState(settings);
  const choose = (provider: AIProvider) => setS((p) => ({ ...p, provider, model: provider === p.provider ? p.model : DEFAULT_MODELS[provider] || p.model }));
  const options: { id: AIProvider; title: string; desc: string }[] = [
    { id: "offline", title: "Offline", desc: "Bez klucza. Wikipedia, OpenStreetMap, Wikivoyage, szacunki." },
    { id: "gemini", title: "Google Gemini (polecane)", desc: "Darmowy klucz z Google AI Studio. Szuka w Google: viralowe miejsca, aktualne ceny biletów i ostrzeżenia." },
    { id: "openai", title: "OpenAI", desc: "Płatny klucz z platform.openai.com. Szuka w internecie (web search)." },
  ];

  return (
    <Modal
      title="Ustawienia asystenta"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Anuluj</Button>
          <Button variant="primary" onClick={() => onSave(s)}>Zapisz</Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-2">
          {options.map((o) => (
            <button key={o.id} type="button" onClick={() => choose(o.id)} className={cx("flex items-start gap-3 rounded-2xl border p-3 text-left", s.provider === o.id ? "border-brand bg-brand-soft" : "border-line hover:border-line-strong")}>
              <span className={cx("mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border-2", s.provider === o.id ? "border-brand" : "border-line-strong")}>
                {s.provider === o.id && <span className="size-2 rounded-full bg-brand" />}
              </span>
              <span>
                <span className="block text-sm font-semibold text-ink">{o.title}</span>
                <span className="block text-xs text-muted">{o.desc}</span>
              </span>
            </button>
          ))}
        </div>

        {s.provider !== "offline" && (
          <>
            <Field label="Klucz API" hint="Klucz zostaje w Twojej przeglądarce i trafia wyłącznie do API wybranego dostawcy.">
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                <input type="password" autoComplete="off" spellCheck={false} className="field pl-9 font-mono" value={s.apiKey} onChange={(e) => setS({ ...s, apiKey: e.target.value })} placeholder={s.provider === "gemini" ? "AIza…" : "sk-…"} />
              </div>
            </Field>
            <Field label="Model">
              <input className="field font-mono" value={s.model} onChange={(e) => setS({ ...s, model: e.target.value })} placeholder={DEFAULT_MODELS[s.provider]} />
            </Field>
            <label className="flex items-start gap-2 text-xs text-ink-2">
              <input type="checkbox" className="mt-0.5" checked={s.rememberKey} onChange={(e) => setS({ ...s, rememberKey: e.target.checked })} />
              <span>Zapamiętaj klucze na tym urządzeniu. Bez tego znikają po zamknięciu karty. Nie zaznaczaj na wspólnym komputerze.</span>
            </label>
          </>
        )}

        <div className="rounded-2xl border border-line p-3">
          <Field
            label="Klucz Google Places API (opcjonalnie)"
            hint={
              <>
                Prawdziwe oceny ★ i liczba opinii z Map Google w zakładce Odkrywaj. Utwórz klucz w Google Cloud Console z włączonym „Places API (New)” i ogranicz go do swojej domeny. Klucz trafia tylko do places.googleapis.com.
              </>
            }
          >
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <input type="password" autoComplete="off" spellCheck={false} className="field pl-9 font-mono" value={s.placesKey} onChange={(e) => setS({ ...s, placesKey: e.target.value })} placeholder="AIza…" />
            </div>
          </Field>
          {s.provider === "offline" && (
            <label className="mt-2 flex items-start gap-2 text-xs text-ink-2">
              <input type="checkbox" className="mt-0.5" checked={s.rememberKey} onChange={(e) => setS({ ...s, rememberKey: e.target.checked })} />
              <span>Zapamiętaj klucz na tym urządzeniu.</span>
            </label>
          )}
        </div>
      </div>
    </Modal>
  );
}
