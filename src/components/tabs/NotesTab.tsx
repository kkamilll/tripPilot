"use client";

import { Copy, ExternalLink, FileText, Plus, Trash2 } from "lucide-react";
import React, { useState } from "react";
import { Button, Card, cx, Empty, Field, IconButton, Segmented } from "@/components/ui";
import { RichText } from "@/components/ui/RichText";
import { useToast } from "@/components/ui/Toast";
import type { TripUpdater } from "@/hooks/useTrips";
import { NOTE_TYPES } from "@/lib/catalog";
import { uid } from "@/lib/util";
import { safeUrl } from "@/lib/validate";
import type { NoteType, Trip } from "@/types/trip";

export function NotesTab({ trip, update }: { trip: Trip; update: TripUpdater }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<NoteType | "all">("all");
  const [f, setF] = useState({ title: "", type: "flight" as NoteType, content: "", code: "", link: "" });
  const [linkError, setLinkError] = useState(false);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.title.trim()) return;
    const link = f.link.trim() ? safeUrl(f.link) : undefined;
    if (f.link.trim() && !link) return setLinkError(true);
    update((t) => ({
      ...t,
      notes: [
        { id: uid("note"), title: f.title.trim().slice(0, 300), type: f.type, content: f.content.trim().slice(0, 4000), ...(f.code.trim() ? { referenceCode: f.code.trim().slice(0, 120) } : {}), ...(link ? { link } : {}) },
        ...t.notes,
      ],
    }));
    setF({ title: "", type: f.type, content: "", code: "", link: "" });
    setLinkError(false);
    setOpen(false);
  }

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      toast("Skopiowano kod");
    } catch {
      toast("Nie udało się skopiować");
    }
  }

  const types = Object.keys(NOTE_TYPES) as NoteType[];
  const shown = trip.notes.filter((n) => filter === "all" || n.type === filter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={filter}
          onChange={setFilter}
          options={[{ value: "all" as const, label: `Wszystkie (${trip.notes.length})` }, ...types.filter((t) => trip.notes.some((n) => n.type === t)).map((t) => ({ value: t, label: `${NOTE_TYPES[t].emoji} ${NOTE_TYPES[t].label}` }))]}
        />
        <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setOpen((o) => !o)}>Nowa notatka</Button>
      </div>

      {open && (
        <Card className="anim-rise p-4">
          <form onSubmit={submit} className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {types.map((t) => (
                <button key={t} type="button" onClick={() => setF({ ...f, type: t })} className={cx("rounded-full border px-3 py-1 text-xs font-medium", f.type === t ? "border-brand bg-brand-soft text-brand-ink" : "border-line text-ink-2")}>
                  {NOTE_TYPES[t].emoji} {NOTE_TYPES[t].label}
                </button>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
              <Field label="Tytuł">
                <input className="field" required autoFocus value={f.title} maxLength={300} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="np. Lot WAW → LIS" />
              </Field>
              <Field label="Kod rezerwacji">
                <input className="field font-mono" value={f.code} maxLength={120} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder="np. X7K2QP" />
              </Field>
            </div>
            <Field label="Szczegóły">
              <textarea className="field min-h-20" value={f.content} maxLength={4000} onChange={(e) => setF({ ...f, content: e.target.value })} placeholder="Godziny, adres, telefon…" />
            </Field>
            <Field label="Link" hint={linkError ? <span className="text-bad">Niepoprawny adres (dozwolone http, https, mailto, tel).</span> : undefined}>
              <input className="field" value={f.link} maxLength={2048} onChange={(e) => { setF({ ...f, link: e.target.value }); setLinkError(false); }} placeholder="https://…" />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setOpen(false)}>Anuluj</Button>
              <Button variant="primary" type="submit">Zapisz</Button>
            </div>
          </form>
        </Card>
      )}

      {trip.notes.length === 0 && !open ? (
        <Empty icon={<FileText className="size-5" />} title="Brak notatek" action={<Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setOpen(true)}>Dodaj pierwszą</Button>}>
          Numery lotów, adres noclegu, kody biletów i ważne kontakty w jednym miejscu.
        </Empty>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {shown.map((n) => {
            const href = safeUrl(n.link);
            return (
              <Card key={n.id} className="flex flex-col p-4">
                <div className="flex items-start gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-chip text-base">{NOTE_TYPES[n.type].emoji}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-ink">{n.title}</p>
                    <p className="text-xs text-muted">{NOTE_TYPES[n.type].label}</p>
                  </div>
                  <IconButton label="Usuń notatkę" className="hover:text-bad" onClick={() => update((t) => ({ ...t, notes: t.notes.filter((x) => x.id !== n.id) }))}>
                    <Trash2 className="size-4" />
                  </IconButton>
                </div>
                {n.content && <RichText text={n.content} className="mt-2 text-sm leading-relaxed text-ink-2" />}
                {(n.referenceCode || href) && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                    {n.referenceCode && (
                      <button type="button" onClick={() => copy(n.referenceCode!)} className="inline-flex items-center gap-1.5 rounded-lg bg-brand-soft px-2.5 py-1 font-mono text-xs font-semibold text-brand-ink" title="Kopiuj">
                        {n.referenceCode} <Copy className="size-3" />
                      </button>
                    )}
                    {href && (
                      <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-xs font-medium text-brand-ink hover:underline">
                        Otwórz link <ExternalLink className="size-3" />
                      </a>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
