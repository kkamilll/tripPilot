"use client";

import { Check, ExternalLink, MapPin, Plus } from "lucide-react";
import React from "react";
import { cx } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import type { TripUpdater } from "@/hooks/useTrips";
import { addToPlan, inPlan, planItemFrom, type PlanCandidate, type SocialLink } from "@/lib/discover";
import { tripDays } from "@/lib/util";
import { safeUrl } from "@/lib/validate";
import type { Trip } from "@/types/trip";

export interface MapFocus {
  lat: number;
  lng: number;
  label: string;
  nonce: number;
}

/** Przycisk „Dodaj do planu” z wyborem dnia (natywny select — działa też na telefonie). */
export function AddToPlan({ trip, update, candidate, className }: { trip: Trip; update: TripUpdater; candidate: PlanCandidate; className?: string }) {
  const toast = useToast();
  const days = tripDays(trip);
  if (inPlan(trip, candidate.title)) {
    return (
      <span className={cx("inline-flex items-center gap-1 rounded-lg bg-ok/12 px-2.5 py-1.5 text-xs font-medium text-ok", className)}>
        <Check className="size-3.5" /> W planie
      </span>
    );
  }
  return (
    <label className={cx("relative inline-flex cursor-pointer items-center gap-1 rounded-lg bg-brand px-2.5 py-1.5 text-xs font-semibold text-on-brand hover:bg-brand-hover", className)}>
      <Plus className="size-3.5" /> Do planu
      <select
        aria-label={`Dodaj ${candidate.title} do planu`}
        className="absolute inset-0 cursor-pointer opacity-0"
        value=""
        onChange={(e) => {
          const v = e.target.value;
          const item = planItemFrom(trip, candidate, v === "auto" ? undefined : Number(v));
          if (!item) return toast("Plan jest pełny — usuń coś albo wydłuż podróż");
          // Układanie jest deterministyczne: liczymy je też tu, żeby pokazać faktyczną godzinę.
          const placed = addToPlan(trip, item).itinerary.find((i) => i.id === item.id) ?? item;
          update((t) => addToPlan(t, item));
          toast(`Dodano do dnia ${placed.day}, ${placed.time}: ${placed.title}${trip.autoArrange === false ? "" : " · dzień ułożony na nowo"}`);
        }}
      >
        <option value="" disabled>Wybierz dzień</option>
        <option value="auto">Najlepiej pasujący dzień</option>
        {Array.from({ length: days }, (_, i) => (
          <option key={i} value={i + 1}>Dzień {i + 1}</option>
        ))}
      </select>
    </label>
  );
}

export function ShowOnMap({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1 rounded-lg bg-chip px-2.5 py-1.5 text-xs font-medium text-ink-2 hover:text-ink">
      <MapPin className="size-3.5" /> Na mapie
    </button>
  );
}

export function LinkChips({ links, className }: { links: SocialLink[]; className?: string }) {
  return (
    <span className={cx("flex flex-wrap gap-1", className)}>
      {links.flatMap((l) => {
        // Linki bywają z zewnątrz (AI, mapa) — tylko http(s), nigdy javascript: itp.
        const url = safeUrl(l.url);
        return url && /^https?:/.test(url) ? [{ ...l, url }] : [];
      }).map((l) => (
        <a
          key={l.label + l.url}
          href={l.url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="inline-flex items-center gap-0.5 rounded-md border border-line px-1.5 py-0.5 text-[11px] font-medium text-muted hover:border-line-strong hover:text-ink"
        >
          {l.label} <ExternalLink className="size-2.5" />
        </a>
      ))}
    </span>
  );
}

const compact = new Intl.NumberFormat("pl-PL", { notation: "compact", maximumFractionDigits: 1 });
export const formatCompact = (n: number) => compact.format(n);

export function Stars({ rating, reviews }: { rating: number; reviews?: number }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink">
      <span className="text-[#e0a100]">★</span> {rating.toFixed(1)}
      {reviews !== undefined && <span className="font-normal text-muted">({formatCompact(reviews)})</span>}
    </span>
  );
}
