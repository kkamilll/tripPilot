"use client";

import { BedDouble, KeyRound, X } from "lucide-react";
import React, { useMemo, useState } from "react";
import { LinkChips, ShowOnMap, Stars, type MapFocus } from "@/components/PlaceBits";
import { Failed, Loading } from "@/components/tabs/DiscoverTab";
import { LiveCard, VoyageSections } from "@/components/tabs/GuideTab";
import { Badge, Button, Card, cx, Segmented } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { useAsync } from "@/hooks/useAsync";
import type { TripUpdater } from "@/hooks/useTrips";
import { describeRated, isCrowdFavourite, searchStays, STAY_QUERIES, type RatedPlace, type StayCategory } from "@/lib/api/googlePlaces";
import { voyageGuide } from "@/lib/api/wikivoyage";
import { formatMoney } from "@/lib/money";
import { plural } from "@/lib/util";
import { avgDistanceToPlan, clearBase, findStays, nightCost, nights, planCenter, rankStays, setBase, STAY_KINDS, stayLinks, type Stay, type StayKind } from "@/lib/stays";
import type { AISettings, Trip } from "@/types/trip";

type Focus = (f: Omit<MapFocus, "nonce">) => void;

const km = (n: number) => (n < 1 ? `${Math.round(n * 1000)} m` : `${n.toFixed(1)} km`);

export function StaysView({ trip, update, settings, onOpenSettings, onShowOnMap }: { trip: Trip; update: TripUpdater; settings: AISettings; onOpenSettings: () => void; onShowOnMap: Focus }) {
  const hasGoogle = !!settings.placesKey.trim();
  const [source, setSource] = useState<"google" | "osm">(hasGoogle ? "google" : "osm");
  const voyage = useAsync(`voyage:${trip.destination}:${trip.centerLat},${trip.centerLng}`, () => voyageGuide(trip.centerLat, trip.centerLng, trip.destination));
  const n = nights(trip);
  const center = planCenter(trip);

  return (
    <div className="space-y-4">
      <BaseCard trip={trip} update={update} onShowOnMap={onShowOnMap} />

      <Card className="space-y-2 p-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink"><BedDouble className="size-4 text-brand" /> Szukaj noclegu na swoje daty</p>
        <p className="text-xs text-muted">
          {trip.startDate ? `${trip.startDate} → ${trip.endDate} · ` : ""}{plural(n, ["noc", "noce", "nocy"])} · {trip.travelers} os. Linki otwierają wyszukiwarki z wpisanymi datami i liczbą osób.
        </p>
        <LinkChips links={stayLinks(trip)} />
        <p className="text-xs text-ink-2">
          {center.fromPlan
            ? "📍 Ranking poniżej premiuje noclegi blisko miejsc z Twojego planu — mniej dojazdów, więcej zwiedzania."
            : "📍 Dodaj miejsca do planu, a polecę noclegi najbliżej nich. Na razie liczę odległość od centrum."}
        </p>
      </Card>

      <Segmented<"google" | "osm">
        value={source}
        onChange={setSource}
        options={[
          { value: "google", label: "★ Najlepiej oceniane (Google)" },
          { value: "osm", label: "Wszystkie w okolicy (OpenStreetMap)" },
        ]}
      />
      {source === "google" ? (
        hasGoogle ? (
          <GoogleStays trip={trip} update={update} settings={settings} onShowOnMap={onShowOnMap} />
        ) : (
          <Card className="p-4 text-sm text-ink-2">
            <p className="mb-1 font-semibold text-ink">Oceny ★ i liczba opinii hoteli z Map Google</p>
            <p className="mb-3 text-xs text-muted">Dodaj klucz Google Places API w ustawieniach. Bez klucza pokażę noclegi z mapy z gwiazdkami hotelowymi, szacowaną ceną i odległością od Twojego planu.</p>
            <div className="flex gap-2">
              <Button variant="primary" icon={<KeyRound className="size-4" />} onClick={onOpenSettings}>Dodaj klucz</Button>
              <Button onClick={() => setSource("osm")}>Pokaż noclegi z mapy</Button>
            </div>
          </Card>
        )
      ) : (
        <OsmStays trip={trip} update={update} onShowOnMap={onShowOnMap} />
      )}

      <LiveCard trip={trip} settings={settings} topic="stay" onOpenSettings={onOpenSettings} update={update} />
      <VoyageSections state={voyage} keys={["sleep"]} />
    </div>
  );
}

function BaseCard({ trip, update, onShowOnMap }: { trip: Trip; update: TripUpdater; onShowOnMap: Focus }) {
  const toast = useToast();
  if (!trip.base) return null;
  const avg = avgDistanceToPlan(trip, trip.base);
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 border-brand/40 p-4">
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">Twój nocleg</p>
        <p className="font-medium text-ink">🛏️ {trip.base.name}</p>
        <p className="text-xs text-muted">Każdy dzień w planie zaczyna się i kończy tutaj{avg !== undefined ? ` · średnio ${km(avg)} do miejsc z planu` : ""}.</p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <ShowOnMap onClick={() => onShowOnMap({ lat: trip.base!.lat, lng: trip.base!.lng, label: trip.base!.name })} />
        <Button size="sm" icon={<X className="size-3.5" />} onClick={() => { update(clearBase); toast("Usunięto nocleg z planu"); }}>Usuń</Button>
      </div>
    </Card>
  );
}

function SetBaseButton({ trip, update, place, note }: { trip: Trip; update: TripUpdater; place: { name: string; lat: number; lng: number }; note: string }) {
  const toast = useToast();
  const active = trip.base && trip.base.name === place.name && Math.abs(trip.base.lat - place.lat) < 1e-4;
  if (active) return <Badge tone="brand">✓ Twój nocleg</Badge>;
  return (
    <Button
      size="sm"
      variant="primary"
      icon={<BedDouble className="size-3.5" />}
      onClick={() => {
        update((t) => setBase(t, place, note));
        toast(`Nocleg: ${place.name} · trasy dni liczone od hotelu, notatka zapisana`);
      }}
    >
      Mój nocleg
    </Button>
  );
}

function PlanDistance({ trip, at }: { trip: Trip; at: { lat: number; lng: number } }) {
  const avg = avgDistanceToPlan(trip, at);
  if (avg === undefined) return null;
  return <span className={cx(avg < 1.5 ? "text-ok" : avg > 4 ? "text-warn" : "")}>· śr. {km(avg)} do Twoich miejsc</span>;
}

function GoogleStays({ trip, update, settings, onShowOnMap }: { trip: Trip; update: TripUpdater; settings: AISettings; onShowOnMap: Focus }) {
  const [cat, setCat] = useState<StayCategory>("hotels");
  const c = planCenter(trip);
  const { data, loading, error, reload } = useAsync(`gps:${cat}:${c.lat.toFixed(3)},${c.lng.toFixed(3)}`, () => searchStays(settings.placesKey, cat, c, trip.destination));
  return (
    <div className="space-y-3">
      <Segmented<StayCategory> value={cat} onChange={setCat} options={(Object.keys(STAY_QUERIES) as StayCategory[]).map((k) => ({ value: k, label: `${STAY_QUERIES[k].emoji} ${STAY_QUERIES[k].label}` }))} />
      {loading ? (
        <Loading text="Pobieram oceny noclegów z Google…" />
      ) : error || !data?.length ? (
        <Failed text={error ? "Google Places nie odpowiedział. Sprawdź, czy klucz ma włączone „Places API (New)”." : "Brak wyników."} onRetry={reload} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data.map((p, i) => <GoogleStayCard key={p.id} trip={trip} update={update} p={p} rank={i + 1} hostel={cat === "hostels"} onShowOnMap={onShowOnMap} />)}
        </div>
      )}
    </div>
  );
}

function GoogleStayCard({ trip, update, p, rank, hostel, onShowOnMap }: { trip: Trip; update: TripUpdater; p: RatedPlace; rank: number; hostel: boolean; onShowOnMap: Focus }) {
  const night = hostel ? nightCost(trip, { kind: "hostel" }) : nightCost(trip, { priceLevel: p.price });
  return (
    <Card className="space-y-1.5 p-3.5">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 font-medium text-ink"><span className="mr-1 text-xs font-semibold text-muted">#{rank}</span> {p.name} {isCrowdFavourite(p) && <span title="Tysiące opinii">🔥</span>}</p>
        <Stars rating={p.rating} reviews={p.reviews} />
      </div>
      <p className="flex flex-wrap gap-x-2 text-xs text-muted">
        {p.type && <span>{p.type}</span>}
        <span title="Szacunek wg poziomu cen i kraju — sprawdź dokładną cenę w wyszukiwarce">· ~{formatMoney(night, trip.currency)}/noc</span>
        {p.address && <span>· {p.address}</span>}
        <PlanDistance trip={trip} at={p} />
      </p>
      {p.summary && <p className="text-xs text-ink-2">{p.summary}</p>}
      <div className="flex flex-wrap items-center gap-1.5 pt-1">
        <SetBaseButton trip={trip} update={update} place={p} note={describeRated(p)} />
        <ShowOnMap onClick={() => onShowOnMap({ lat: p.lat, lng: p.lng, label: p.name })} />
        <LinkChips links={[...(p.mapsUrl ? [{ label: "Google", url: p.mapsUrl }] : []), ...stayLinks(trip, p.name).filter((l) => l.label !== "Opinie")]} />
      </div>
    </Card>
  );
}

function OsmStays({ trip, update, onShowOnMap }: { trip: Trip; update: TripUpdater; onShowOnMap: Focus }) {
  const [kind, setKind] = useState<StayKind | "all">("all");
  const { data, loading, error, reload } = useAsync(`stays:${trip.centerLat},${trip.centerLng}`, () => findStays(trip.centerLat, trip.centerLng, 3000));
  const list = useMemo(() => rankStays(trip, (data ?? []).filter((s) => kind === "all" || s.kind === kind)).slice(0, 40), [data, kind, trip]);
  if (loading) return <Loading text="Szukam noclegów w okolicy…" />;
  if (error || !data?.length) return <Failed text="Nie udało się pobrać noclegów z OpenStreetMap (serwer bywa zajęty)." onRetry={reload} />;
  const kinds = (Object.keys(STAY_KINDS) as StayKind[]).filter((k) => data.some((s) => s.kind === k));
  return (
    <div className="space-y-3">
      <Segmented<StayKind | "all"> value={kind} onChange={setKind} options={[{ value: "all", label: "Wszystkie" }, ...kinds.map((k) => ({ value: k, label: `${STAY_KINDS[k].emoji} ${STAY_KINDS[k].label}` }))]} />
      <p className="text-xs text-muted">Kolejność: położenie względem Twojego planu, standard (★ hotelowe) i znane miejsca. Cena to szacunek za noc dla {trip.travelers} os. — dokładną sprawdzisz w linkach.</p>
      <div className="grid gap-2 md:grid-cols-2">
        {list.map((s) => <OsmStayCard key={s.id} trip={trip} update={update} s={s} onShowOnMap={onShowOnMap} />)}
      </div>
    </div>
  );
}

function OsmStayCard({ trip, update, s, onShowOnMap }: { trip: Trip; update: TripUpdater; s: Stay; onShowOnMap: Focus }) {
  const night = nightCost(trip, s);
  const note = [`${STAY_KINDS[s.kind].label}${s.stars ? ` ${"★".repeat(s.stars)}` : ""}`, s.address, s.website].filter(Boolean).join(" · ");
  return (
    <Card className={cx("space-y-1 p-3", s.famous && "border-ai/40")}>
      <p className="font-medium text-ink">
        <span className="mr-1.5" aria-hidden>{STAY_KINDS[s.kind].emoji}</span>
        {s.name} {s.stars ? <span className="text-xs text-warn">{"★".repeat(s.stars)}</span> : null} {s.famous && <Badge tone="ai">⭐ Znany</Badge>}
      </p>
      <p className="flex flex-wrap gap-x-2 text-xs text-muted">
        <span>{STAY_KINDS[s.kind].label}</span>
        {s.address && <span>· {s.address}</span>}
        <span title="Szacunek wg typu, gwiazdek i poziomu cen w kraju">· ~{formatMoney(night, trip.currency)}/noc</span>
        <PlanDistance trip={trip} at={s} />
      </p>
      <div className="flex flex-wrap items-center gap-1.5 pt-1">
        <SetBaseButton trip={trip} update={update} place={s} note={note} />
        <ShowOnMap onClick={() => onShowOnMap({ lat: s.lat, lng: s.lng, label: s.name })} />
        <LinkChips links={[...stayLinks(trip, s.name), ...(s.website ? [{ label: "Strona", url: s.website }] : [])]} />
      </div>
    </Card>
  );
}

