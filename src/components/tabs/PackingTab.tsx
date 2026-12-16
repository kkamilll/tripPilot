"use client";

import { Backpack, Minus, Plus, RotateCcw, Sparkles, Star, Trash2 } from "lucide-react";
import React, { useState } from "react";
import { Button, Card, cx, Empty, IconButton, Progress } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import type { TripUpdater } from "@/hooks/useTrips";
import { PACKING_CATEGORIES, TRIP_TYPES, WEATHER_TYPES } from "@/lib/catalog";
import { missingPacking } from "@/lib/planner/packing";
import { uid } from "@/lib/util";
import type { PackingCategory, PackingItem, Trip } from "@/types/trip";

export function PackingTab({ trip, update }: { trip: Trip; update: TripUpdater }) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [category, setCategory] = useState<PackingCategory>("clothes");
  const [onlyLeft, setOnlyLeft] = useState(false);

  const total = trip.packing.length;
  const packed = trip.packing.filter((p) => p.packed).length;
  const essentialsLeft = trip.packing.filter((p) => p.essential && !p.packed).length;

  const patch = (id: string, fn: (p: PackingItem) => PackingItem | null) =>
    update((t) => ({ ...t, packing: t.packing.flatMap((p) => (p.id === id ? (fn(p) ?? []) : [p])) }));

  function generate() {
    const missing = missingPacking(trip);
    if (!missing.length) return toast("Masz już wszystko z podstawowej listy");
    update((t) => ({ ...t, packing: [...t.packing, ...missing] }));
    toast(`Dodano ${missing.length} rzeczy`);
  }

  function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    update((t) => ({ ...t, packing: [...t.packing, { id: uid("pack"), name: name.trim().slice(0, 300), quantity: 1, category, packed: false }] }));
    setName("");
  }

  const groups = (Object.keys(PACKING_CATEGORIES) as PackingCategory[])
    .map((c) => ({ c, items: trip.packing.filter((p) => p.category === c && (!onlyLeft || !p.packed)) }))
    .filter((g) => g.items.length);

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-display text-2xl font-semibold">{total ? `${Math.round((packed / total) * 100)}% spakowane` : "Lista pakowania"}</p>
            <p className="text-xs text-muted">
              {packed} z {total} rzeczy{essentialsLeft > 0 && <span className="text-warn"> · {essentialsLeft} niezbędnych zostało</span>}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {packed > 0 && (
              <Button size="sm" variant="ghost" icon={<RotateCcw className="size-3.5" />} onClick={() => update((t) => ({ ...t, packing: t.packing.map((p) => ({ ...p, packed: false })) }))}>
                Odznacz wszystko
              </Button>
            )}
            <Button size="sm" variant="ai" icon={<Sparkles className="size-3.5" />} onClick={generate}>Uzupełnij listę</Button>
          </div>
        </div>
        {total > 0 && <Progress className="mt-4 h-2" value={(packed / total) * 100} tone="ok" />}
        <p className="mt-3 text-[11px] text-muted">
          Lista dopasowana do: {TRIP_TYPES[trip.tripType].label.toLowerCase()}, {WEATHER_TYPES[trip.weather].label.toLowerCase()}. Zmienisz to w edycji podróży.
        </p>
      </Card>

      <form onSubmit={add} className="flex gap-2">
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Dodaj rzecz, np. aparat" maxLength={300} aria-label="Nazwa rzeczy" />
        <select className="field w-44 shrink-0" value={category} onChange={(e) => setCategory(e.target.value as PackingCategory)} aria-label="Kategoria">
          {Object.entries(PACKING_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v.emoji} {v.label}</option>)}
        </select>
        <Button variant="primary" type="submit" icon={<Plus className="size-4" />}><span className="hidden sm:inline">Dodaj</span></Button>
      </form>

      {total === 0 ? (
        <Empty icon={<Backpack className="size-5" />} title="Nic tu jeszcze nie ma" action={<Button variant="ai" icon={<Sparkles className="size-4" />} onClick={generate}>Wygeneruj listę</Button>}>
          Wygeneruję listę pod długość wyjazdu, pogodę i styl podróży.
        </Empty>
      ) : (
        <>
          <label className="flex items-center gap-2 text-xs text-ink-2">
            <input type="checkbox" checked={onlyLeft} onChange={(e) => setOnlyLeft(e.target.checked)} /> Pokaż tylko niespakowane
          </label>
          <div className="grid gap-4 md:grid-cols-2">
            {groups.map(({ c, items }) => (
              <Card key={c} className="p-3">
                <p className="mb-1 px-1 text-xs font-semibold text-muted">{PACKING_CATEGORIES[c].emoji} {PACKING_CATEGORIES[c].label}</p>
                <ul>
                  {items.map((p) => (
                    <li key={p.id} className="group flex items-center gap-2 rounded-lg px-1 py-1 hover:bg-sunken">
                      <input type="checkbox" className="size-4 shrink-0" checked={p.packed} onChange={() => patch(p.id, (x) => ({ ...x, packed: !x.packed }))} aria-label={`Spakowane: ${p.name}`} />
                      <span className={cx("min-w-0 flex-1 truncate text-sm", p.packed ? "text-muted line-through" : "text-ink")}>{p.name}</span>
                      <button type="button" onClick={() => patch(p.id, (x) => ({ ...x, essential: !x.essential || undefined }))} title={p.essential ? "Niezbędne" : "Oznacz jako niezbędne"} className={cx("shrink-0", p.essential ? "text-warn" : "text-line-strong opacity-0 group-hover:opacity-100")}>
                        <Star className="size-3.5" fill={p.essential ? "currentColor" : "none"} />
                      </button>
                      <span className="flex shrink-0 items-center">
                        <IconButton label="Mniej" className="size-6" onClick={() => patch(p.id, (x) => ({ ...x, quantity: Math.max(1, x.quantity - 1) }))}><Minus className="size-3" /></IconButton>
                        <span className="w-6 text-center text-xs tabular-nums text-ink-2">{p.quantity}</span>
                        <IconButton label="Więcej" className="size-6" onClick={() => patch(p.id, (x) => ({ ...x, quantity: Math.min(999, x.quantity + 1) }))}><Plus className="size-3" /></IconButton>
                      </span>
                      <IconButton label="Usuń" className="size-6 opacity-0 hover:text-bad group-hover:opacity-100 focus:opacity-100" onClick={() => patch(p.id, () => null)}><Trash2 className="size-3.5" /></IconButton>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
