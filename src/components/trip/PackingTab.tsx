"use client";

/** Lista pakowania: generowana z długości wyjazdu, pogody i zainteresowań, potem dowolnie edytowana. */
import { Backpack, Plus, RotateCcw, Trash2, Wand2 } from "lucide-react";
import React, { useState } from "react";
import { Button, Card, cx, Empty, Field, IconButton, Progress } from "@/components/ui";
import { PACKING_CATEGORIES } from "@/lib/catalog";
import { CLIMATES, guessClimate, packingList, type Climate } from "@/lib/packing";
import { uid } from "@/lib/util";
import type { DayForecast, PackingCategory, Trip } from "@/types/trip";

type Update = (fn: (t: Trip) => Trip) => void;

export function PackingTab({ trip, update, forecast }: { trip: Trip; update: Update; forecast: DayForecast[] }) {
  const [climate, setClimate] = useState<Climate>(() => guessClimate(trip, forecast));
  const [name, setName] = useState("");
  const [category, setCategory] = useState<PackingCategory>("other");
  const items = trip.packing;
  const packed = items.filter((i) => i.packed).length;

  function generate() {
    const fresh = packingList(trip, climate);
    update((t) => {
      const have = new Set(t.packing.map((p) => p.name.toLowerCase()));
      return { ...t, packing: [...t.packing, ...fresh.filter((p) => !have.has(p.name.toLowerCase()))] };
    });
  }

  const setItem = (id: string, patch: Partial<Trip["packing"][number]>) =>
    update((t) => ({ ...t, packing: t.packing.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));

  const generator = (
    <div className="flex flex-wrap items-end gap-2">
      <Field label={forecast.length ? "Pogoda (z prognozy)" : "Spodziewana pogoda"} className="min-w-48 flex-1">
        <select className="field" value={climate} onChange={(e) => setClimate(e.target.value as Climate)}>
          {(Object.keys(CLIMATES) as Climate[]).map((c) => (
            <option key={c} value={c}>{CLIMATES[c]}</option>
          ))}
        </select>
      </Field>
      <Button variant={items.length ? "secondary" : "primary"} icon={<Wand2 className="size-4" />} onClick={generate}>
        {items.length ? "Dopisz brakujące" : "Przygotuj listę"}
      </Button>
    </div>
  );

  if (!items.length)
    return (
      <Card className="space-y-4 p-4">
        <Empty icon={<Backpack className="size-5" />} title="Lista pakowania jest pusta">
          Przygotujemy ją z długości wyjazdu ({trip.days.length} dni), pogody i Waszych zainteresowań. Potem możesz ją dowolnie zmieniać.
        </Empty>
        {generator}
      </Card>
    );

  const groups = (Object.keys(PACKING_CATEGORIES) as PackingCategory[]).map((c) => ({ c, list: items.filter((i) => i.category === c) })).filter((g) => g.list.length);

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium">Spakowane: {packed} z {items.length}</p>
          {packed > 0 && (
            <Button size="sm" variant="ghost" icon={<RotateCcw className="size-3.5" />} onClick={() => update((t) => ({ ...t, packing: t.packing.map((p) => ({ ...p, packed: false })) }))}>
              Odznacz wszystko
            </Button>
          )}
        </div>
        <Progress className="mt-2" value={(packed / items.length) * 100} tone={packed === items.length ? "ok" : "brand"} />
      </Card>

      <div className="columns-1 gap-4 md:columns-2">
        {groups.map(({ c, list }) => (
          <Card key={c} className="mb-4 break-inside-avoid p-4">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{PACKING_CATEGORIES[c]}</h3>
            <ul>
              {list.map((p) => (
                <li key={p.id} className="group flex items-center gap-2 py-1">
                  <input type="checkbox" checked={p.packed} onChange={(e) => setItem(p.id, { packed: e.target.checked })} aria-label={p.name} />
                  <span className={cx("min-w-0 flex-1 text-sm", p.packed && "text-muted line-through")}>{p.name}</span>
                  <input
                    className="w-12 rounded-lg bg-transparent px-1 text-right text-xs text-muted focus:bg-sunken focus:outline-none"
                    type="number"
                    min={1}
                    max={99}
                    value={p.qty}
                    aria-label={`Ilość: ${p.name}`}
                    onChange={(e) => setItem(p.id, { qty: Math.max(1, Math.min(99, Number(e.target.value) || 1)) })}
                  />
                  <IconButton label={`Usuń: ${p.name}`} className="opacity-0 group-hover:opacity-100 focus:opacity-100" onClick={() => update((t) => ({ ...t, packing: t.packing.filter((x) => x.id !== p.id) }))}>
                    <Trash2 className="size-3.5" />
                  </IconButton>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>

      <Card className="space-y-3 p-4">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const n = name.trim();
            if (!n) return;
            update((t) => ({ ...t, packing: [...t.packing, { id: uid("pack"), name: n, qty: 1, category, packed: false }] }));
            setName("");
          }}
        >
          <Field label="Dodaj rzecz" className="min-w-48 flex-1">
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="np. Aparat" maxLength={120} />
          </Field>
          <Field label="Kategoria">
            <select className="field" value={category} onChange={(e) => setCategory(e.target.value as PackingCategory)}>
              {(Object.keys(PACKING_CATEGORIES) as PackingCategory[]).map((c) => (
                <option key={c} value={c}>{PACKING_CATEGORIES[c]}</option>
              ))}
            </select>
          </Field>
          <Button type="submit" icon={<Plus className="size-4" />}>Dodaj</Button>
        </form>
        {generator}
      </Card>
    </div>
  );
}
