"use client";

import { Crosshair, Flame, KeyRound, Loader2, RefreshCw, Search, Sparkles, TrendingUp } from "lucide-react";
import React, { useMemo, useState } from "react";
import { AddToPlan, formatCompact, LinkChips, ShowOnMap, Stars, type MapFocus } from "@/components/PlaceBits";
import { Badge, Button, Card, cx, Empty, Segmented } from "@/components/ui";
import { RichText } from "@/components/ui/RichText";
import { StaysView } from "@/components/tabs/StaysView";
import { useAsync } from "@/hooks/useAsync";
import type { TripUpdater } from "@/hooks/useTrips";
import { RATED_QUERIES, describeRated, isCrowdFavourite, priceLabel, searchRated, type RatedCategory } from "@/lib/api/googlePlaces";
import { aiEnabled, describeError, providerName } from "@/lib/api/llm";
import { describeSpot, findSpots, SPOT_KINDS, type SpotKind } from "@/lib/api/overpass";
import { findAttractions, isTrending } from "@/lib/api/wikipedia";
import { findViral, placeLinks, socialSearches, VIRAL_FOCUS, VIRAL_KINDS, type ViralFocus, type ViralResult } from "@/lib/discover";
import { costFromEur, costFromLevel, costFromSpotKind, perPersonLabel } from "@/lib/pricing";
import type { AISettings, Trip } from "@/types/trip";

type View = "viral" | "sights" | "food" | "stays";

export function DiscoverTab({
  trip,
  update,
  settings,
  onOpenSettings,
  onShowOnMap,
}: {
  trip: Trip;
  update: TripUpdater;
  settings: AISettings;
  onOpenSettings: () => void;
  onShowOnMap: (f: Omit<MapFocus, "nonce">) => void;
}) {
  const [view, setView] = useState<View>("viral");

  if (!trip.locationVerified) {
    return (
      <Empty icon={<Crosshair className="size-5" />} title="Najpierw ustaw lokalizację podróży">
        W zakładce Mapa wyszukaj {trip.destination}. Wtedy pokażę popularne atrakcje, najlepsze lokale i to, co jest teraz viralowe.
      </Empty>
    );
  }

  return (
    <div className="space-y-4">
      <Segmented<View>
        value={view}
        onChange={setView}
        options={[
          { value: "viral", label: "🔥 Viral i trendy" },
          { value: "sights", label: "📸 Popularne atrakcje" },
          { value: "food", label: "🍽️ Jedzenie i wyjścia" },
          { value: "stays", label: "🛏️ Noclegi" },
        ]}
      />
      {view === "viral" && <ViralView trip={trip} update={update} settings={settings} onOpenSettings={onOpenSettings} onShowOnMap={onShowOnMap} />}
      {view === "sights" && <SightsView trip={trip} update={update} onShowOnMap={onShowOnMap} />}
      {view === "food" && <FoodView trip={trip} update={update} settings={settings} onOpenSettings={onOpenSettings} onShowOnMap={onShowOnMap} />}
      {view === "stays" && <StaysView trip={trip} update={update} settings={settings} onOpenSettings={onOpenSettings} onShowOnMap={onShowOnMap} />}
    </div>
  );
}

// ---------- Viral ----------

function ViralView({ trip, update, settings, onOpenSettings, onShowOnMap }: { trip: Trip; update: TripUpdater; settings: AISettings; onOpenSettings: () => void; onShowOnMap: (f: Omit<MapFocus, "nonce">) => void }) {
  const [focus, setFocus] = useState<ViralFocus>("all");
  const [result, setResult] = useState<Partial<Record<ViralFocus, ViralResult>>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const live = aiEnabled(settings);
  const current = result[focus];

  async function search() {
    setError(null);
    setBusy("Szukam…");
    try {
      const r = await findViral(trip, settings, focus, setBusy);
      setResult((p) => ({ ...p, [focus]: r }));
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(null);
    }
  }

  const topics = [
    { label: "Jedzenie", q: "food" },
    { label: "Must see", q: "must see" },
    { label: "Ukryte perełki", q: "hidden gems" },
    { label: "Desery", q: "best dessert" },
    { label: "Nocą", q: "nightlife" },
    { label: "Za darmo", q: "free things to do" },
  ];

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2 font-display text-base font-semibold"><Flame className="size-4 text-ai" /> Co jest teraz na topie w {trip.destination}</p>
            <p className="mt-0.5 text-xs text-muted">
              {live
                ? `${providerName(settings)} przeszuka TikToka, Instagrama, opinie Google, Tripadvisora i Reddita, a każde miejsce sprawdzę na mapie.`
                : "Wyszukiwanie viralowych miejsc w sieci działa z darmowym kluczem Gemini (Google AI Studio)."}
            </p>
          </div>
          {!live && (
            <Button variant="ai" icon={<KeyRound className="size-4" />} onClick={onOpenSettings}>
              Dodaj klucz
            </Button>
          )}
        </div>
        {live && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Segmented<ViralFocus> value={focus} onChange={setFocus} options={(Object.keys(VIRAL_FOCUS) as ViralFocus[]).map((f) => ({ value: f, label: VIRAL_FOCUS[f].label }))} />
            <Button variant="ai" icon={busy ? <Loader2 className="size-4 animate-spin" /> : current ? <RefreshCw className="size-4" /> : <Search className="size-4" />} disabled={!!busy} onClick={search}>
              {current ? "Odśwież" : "Szukaj w sieci"}
            </Button>
          </div>
        )}
        {busy && <p className="mt-2 text-xs text-muted">{busy} To może potrwać do minuty.</p>}
        {error && <p className="mt-2 text-xs text-bad">Nie udało się: {error}.</p>}
      </Card>

      {current && (
        <div className="space-y-3">
          {current.summary && <p className="rounded-xl bg-ai-soft px-3 py-2 text-sm text-ink-2">{current.summary}</p>}
          <div className="grid gap-3 md:grid-cols-2">
            {current.places.map((p) => {
              const k = VIRAL_KINDS[p.kind];
              const at = p.lat !== undefined && p.lng !== undefined ? { lat: p.lat, lng: p.lng } : undefined;
              const cost = p.priceEur !== undefined ? costFromEur(trip, p.priceEur) : costFromLevel(trip, p.price, p.kind === "bar" ? "drink" : ["cafe", "sweet", "street"].includes(p.kind) ? "snack" : "food");
              const notes = [
                p.why,
                p.mustTry ? `Co zamówić/zobaczyć: ${p.mustTry}.` : "",
                p.tip ? `Rada: ${p.tip}` : "",
                p.rating ? `Ocena: ★ ${p.rating}${p.reviews ? ` (${p.reviews} opinii)` : ""}.` : "",
                at ? "" : "⚠️ Nie znalazłem dokładnej lokalizacji na mapie — sprawdź adres.",
              ].filter(Boolean).join(" ");
              return (
                <Card key={p.id} className="flex flex-col gap-2 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-ink"><span className="mr-1.5" aria-hidden>{k.emoji}</span>{p.name}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
                        <span>{k.label}</span>
                        {p.area && <span>· {p.area}</span>}
                        {p.price && <span>· {p.price}</span>}
                        {cost > 0 ? <span className="font-medium text-ink-2">· {perPersonLabel(trip, cost)}</span> : p.priceEur === 0 ? <span className="text-ok">· za darmo</span> : null}
                        {!at && <span className="text-warn">· brak pinezki</span>}
                      </p>
                    </div>
                    {p.rating && <Stars rating={p.rating} reviews={p.reviews} />}
                  </div>
                  {p.platforms.length > 0 && (
                    <div className="flex flex-wrap gap-1">{p.platforms.map((x) => <Badge key={x} tone="ai">{x}</Badge>)}</div>
                  )}
                  <p className="text-sm text-ink-2">{p.why}</p>
                  {p.mustTry && <p className="text-xs text-ink-2"><strong className="font-semibold">Co zamówić / zobaczyć:</strong> {p.mustTry}</p>}
                  {p.tip && <p className="text-xs text-muted">💡 {p.tip}</p>}
                  <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
                    <AddToPlan trip={trip} update={update} candidate={{ title: p.name, lat: p.lat, lng: p.lng, category: k.category, location: p.area, notes, estimatedCost: cost, time: p.kind === "bar" ? "21:00" : undefined }} />
                    {at && <ShowOnMap onClick={() => onShowOnMap({ ...at, label: p.name })} />}
                    <LinkChips links={placeLinks(p.name, trip.destination, at)} />
                  </div>
                </Card>
              );
            })}
          </div>
          {current.sources.length > 0 && (
            <details className="text-xs text-muted">
              <summary className="cursor-pointer font-medium hover:text-ink">Źródła ({current.sources.length})</summary>
              <ul className="mt-1.5 space-y-0.5">
                {current.sources.map((s) => (
                  <li key={s.url}><a className="underline hover:text-ink" href={s.url} target="_blank" rel="noopener noreferrer nofollow">{s.title}</a></li>
                ))}
              </ul>
            </details>
          )}
          <p className="text-[11px] text-muted">Wyniki z {new Date(current.at).toLocaleString("pl-PL")}. AI może się mylić — przed wizytą sprawdź godziny otwarcia w opiniach.</p>
        </div>
      )}

      <Card className="p-4">
        <p className="mb-1 text-sm font-semibold text-ink">Sprawdź sam, co jest viralowe</p>
        <p className="mb-3 text-xs text-muted">Gotowe wyszukiwania na TikToku, Instagramie i w Mapach Google. Najświeższe filmiki pokazują kolejki, ceny i to, czy warto.</p>
        <div className="space-y-2">
          {topics.map((t) => (
            <div key={t.q} className="flex flex-wrap items-center gap-2">
              <span className="w-28 shrink-0 text-xs font-medium text-ink-2">{t.label}</span>
              <LinkChips links={socialSearches(trip.destination, t.q).slice(0, 5)} />
            </div>
          ))}
        </div>
      </Card>

      <TrendingTeaser trip={trip} update={update} onShowOnMap={onShowOnMap} />
    </div>
  );
}

/** Atrakcje z wyraźnym wzrostem wyświetleń w ostatnim tygodniu — działa bez klucza. */
function TrendingTeaser({ trip, update, onShowOnMap }: { trip: Trip; update: TripUpdater; onShowOnMap: (f: Omit<MapFocus, "nonce">) => void }) {
  const { data } = useAsync(`attr:${trip.centerLat},${trip.centerLng}`, () => findAttractions(trip.centerLat, trip.centerLng));
  const hot = (data ?? []).filter(isTrending).slice(0, 4);
  if (!hot.length) return null;
  return (
    <Card className="p-4">
      <p className="mb-1 flex items-center gap-2 text-sm font-semibold text-ink"><TrendingUp className="size-4 text-ai" /> Rośnie zainteresowanie w tym tygodniu</p>
      <p className="mb-3 text-xs text-muted">Miejsca, o których ludzie czytają teraz wyraźnie częściej niż zwykle (wyświetlenia Wikipedii).</p>
      <ul className="space-y-2">
        {hot.map((a) => (
          <li key={a.title} className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1 text-sm text-ink">{a.title} <Badge tone="ai">+{Math.round(((a.trend ?? 1) - 1) * 100)}%</Badge></span>
            <AddToPlan trip={trip} update={update} candidate={{ title: a.title, lat: a.lat, lng: a.lng, category: a.category, notes: a.notes, location: a.title }} />
            <ShowOnMap onClick={() => onShowOnMap({ lat: a.lat, lng: a.lng, label: a.title })} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

// ---------- Atrakcje ----------

function SightsView({ trip, update, onShowOnMap }: { trip: Trip; update: TripUpdater; onShowOnMap: (f: Omit<MapFocus, "nonce">) => void }) {
  const { data, loading, error, reload } = useAsync(`attr:${trip.centerLat},${trip.centerLng}`, () => findAttractions(trip.centerLat, trip.centerLng));
  if (loading) return <Loading text="Szukam atrakcji i liczę ich popularność…" />;
  if (error || !data?.length) return <Failed text="Nie znalazłem atrakcji w Wikipedii (albo serwer jest zajęty)." onRetry={reload} />;
  const max = Math.max(...data.map((a) => a.views ?? 0), 1);

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">Kolejność według popularności: ile osób czytało o danym miejscu w ostatnich 30 dniach. 🔥 = wyraźny wzrost zainteresowania w ostatnim tygodniu.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {data.map((a, i) => (
          <Card key={a.title} className="flex gap-3 overflow-hidden p-0">
            {a.thumb ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={a.thumb} alt="" loading="lazy" className="h-auto w-24 shrink-0 object-cover sm:w-28" referrerPolicy="no-referrer" />
            ) : (
              <div className="grid w-24 shrink-0 place-items-center bg-sunken text-2xl sm:w-28">{a.category === "activity" ? "🌳" : "🏛️"}</div>
            )}
            <div className="min-w-0 flex-1 space-y-1.5 py-3 pr-3">
              <p className="font-medium leading-snug text-ink">
                <span className="mr-1 text-xs font-semibold text-muted">#{i + 1}</span> {a.title} {isTrending(a) && <span title="Rośnie zainteresowanie">🔥</span>}
              </p>
              {a.description && <p className="line-clamp-2 text-xs text-muted">{a.description}</p>}
              {a.views !== undefined && (
                <div className="flex items-center gap-2">
                  <div className="h-1 flex-1 overflow-hidden rounded-full bg-chip"><div className="h-full rounded-full bg-ai" style={{ width: `${Math.max(4, ((a.views ?? 0) / max) * 100)}%` }} /></div>
                  <span className="shrink-0 text-[11px] text-muted">{formatCompact(a.views)} wyśw./30 dni</span>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <AddToPlan trip={trip} update={update} candidate={{ title: a.title, lat: a.lat, lng: a.lng, category: a.category, notes: a.notes, location: a.title }} />
                <ShowOnMap onClick={() => onShowOnMap({ lat: a.lat, lng: a.lng, label: a.title })} />
                <LinkChips links={[...(a.link ? [{ label: "Wikipedia", url: a.link }] : []), ...placeLinks(a.title, trip.destination, a).slice(0, 2)]} />
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

// ---------- Jedzenie ----------

const FOOD_KINDS: SpotKind[] = ["restaurant", "street", "cafe", "sweet", "bar"];

function FoodView({ trip, update, settings, onOpenSettings, onShowOnMap }: { trip: Trip; update: TripUpdater; settings: AISettings; onOpenSettings: () => void; onShowOnMap: (f: Omit<MapFocus, "nonce">) => void }) {
  const hasGoogle = !!settings.placesKey.trim();
  const [source, setSource] = useState<"google" | "osm">(hasGoogle ? "google" : "osm");
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented<"google" | "osm">
          value={source}
          onChange={setSource}
          options={[
            { value: "google", label: "★ Najwyżej oceniane (Google)" },
            { value: "osm", label: "Lokalne miejsca (OpenStreetMap)" },
          ]}
        />
      </div>
      {source === "google" ? (
        hasGoogle ? (
          <GoogleRated trip={trip} update={update} settings={settings} onShowOnMap={onShowOnMap} />
        ) : (
          <Card className="p-4 text-sm text-ink-2">
            <p className="mb-1 font-semibold text-ink">Prawdziwe oceny ★ i liczba opinii z Map Google</p>
            <p className="mb-3 text-xs text-muted">Dodaj klucz Google Places API w ustawieniach asystenta (konto Google Cloud z darmowym miesięcznym limitem). Bez klucza zobaczysz lokale z OpenStreetMap z linkami do opinii.</p>
            <div className="flex gap-2">
              <Button variant="primary" icon={<KeyRound className="size-4" />} onClick={onOpenSettings}>Dodaj klucz</Button>
              <Button onClick={() => setSource("osm")}>Pokaż lokale z mapy</Button>
            </div>
          </Card>
        )
      ) : (
        <OsmFood trip={trip} update={update} onShowOnMap={onShowOnMap} />
      )}
    </div>
  );
}

function GoogleRated({ trip, update, settings, onShowOnMap }: { trip: Trip; update: TripUpdater; settings: AISettings; onShowOnMap: (f: Omit<MapFocus, "nonce">) => void }) {
  const [cat, setCat] = useState<RatedCategory>("restaurants");
  const { data, loading, error, reload } = useAsync(`gp:${cat}:${trip.centerLat},${trip.centerLng}`, () => searchRated(settings.placesKey, cat, { lat: trip.centerLat, lng: trip.centerLng }, trip.destination));
  return (
    <div className="space-y-3">
      <Segmented<RatedCategory> value={cat} onChange={setCat} options={(Object.keys(RATED_QUERIES) as RatedCategory[]).map((k) => ({ value: k, label: `${RATED_QUERIES[k].emoji} ${RATED_QUERIES[k].label}` }))} />
      {loading ? (
        <Loading text="Pobieram oceny z Google…" />
      ) : error || !data?.length ? (
        <Failed text={error ? `Google Places: ${describeError(error)}. Sprawdź, czy klucz ma włączone „Places API (New)”.` : "Brak wyników."} onRetry={reload} />
      ) : (
        <>
          <p className="text-xs text-muted">Ranking ważony liczbą opinii (4,7★ z 10 tys. opinii wygrywa z 5,0★ z 12). 🔥 = ulubieniec tłumów (tysiące opinii).</p>
          <div className="grid gap-3 md:grid-cols-2">
            {data.map((p, i) => (
              <Card key={p.id} className="space-y-1.5 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 font-medium text-ink"><span className="mr-1 text-xs font-semibold text-muted">#{i + 1}</span> {p.name} {isCrowdFavourite(p) && <span title="Tysiące opinii">🔥</span>}</p>
                  <Stars rating={p.rating} reviews={p.reviews} />
                </div>
                <p className="flex flex-wrap gap-x-2 text-xs text-muted">
                  {p.type && <span>{p.type}</span>}
                  {p.price !== undefined && <span>· {priceLabel(p.price)} {cat !== "attractions" && p.price > 0 ? perPersonLabel(trip, costFromLevel(trip, p.price, cat === "bars" ? "drink" : cat === "cafes" || cat === "desserts" || cat === "street" ? "snack" : "food")) : ""}</span>}
                  {p.address && <span>· {p.address}</span>}
                  {p.openNow !== undefined && <span className={p.openNow ? "text-ok" : "text-bad"}>· {p.openNow ? "otwarte teraz" : "teraz zamknięte"}</span>}
                </p>
                {p.summary && <p className="text-xs text-ink-2">{p.summary}</p>}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <AddToPlan trip={trip} update={update} candidate={{ title: p.name, lat: p.lat, lng: p.lng, category: cat === "attractions" ? "sightseeing" : "food", notes: describeRated(p), location: p.address, estimatedCost: cat === "attractions" ? 0 : costFromLevel(trip, p.price ?? 2, cat === "bars" ? "drink" : cat === "cafes" || cat === "desserts" || cat === "street" ? "snack" : "food"), time: cat === "bars" ? "21:00" : cat === "breakfast" ? "09:00" : cat === "cafes" || cat === "desserts" ? "16:00" : undefined }} />
                  <ShowOnMap onClick={() => onShowOnMap({ lat: p.lat, lng: p.lng, label: p.name })} />
                  <LinkChips links={[...(p.mapsUrl ? [{ label: "Google", url: p.mapsUrl }] : []), ...placeLinks(p.name, trip.destination, p).slice(1)]} />
                </div>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function OsmFood({ trip, update, onShowOnMap }: { trip: Trip; update: TripUpdater; onShowOnMap: (f: Omit<MapFocus, "nonce">) => void }) {
  const [kind, setKind] = useState<SpotKind | "all">("all");
  const { data, loading, error, reload } = useAsync(`spots:${trip.centerLat},${trip.centerLng}`, () => findSpots(trip.centerLat, trip.centerLng, 2500));
  const list = useMemo(() => (data ?? []).filter((s) => (kind === "all" ? FOOD_KINDS.includes(s.kind) : s.kind === kind)).slice(0, 40), [data, kind]);
  if (loading) return <Loading text="Szukam lokali w okolicy…" />;
  if (error || !data?.length) return <Failed text="Nie udało się pobrać lokali z OpenStreetMap (serwer bywa zajęty)." onRetry={reload} />;
  return (
    <div className="space-y-3">
      <Segmented<SpotKind | "all"> value={kind} onChange={setKind} options={[{ value: "all", label: "Wszystkie" }, ...FOOD_KINDS.map((k) => ({ value: k, label: `${SPOT_KINDS[k].emoji} ${SPOT_KINDS[k].label}` }))]} />
      <p className="text-xs text-muted">Lokalne miejsca (bez sieciówek), najwyżej te najlepiej opisane na mapie. ⭐ Kultowe = mają własny wpis w Wikipedii. Mapa nie ma ocen — kliknij „Opinie”.</p>
      <div className="grid gap-2 md:grid-cols-2">
        {list.map((s) => (
          <Card key={s.id} className={cx("space-y-1 p-3", s.famous && "border-ai/40")}>
            <p className="font-medium text-ink"><span className="mr-1.5" aria-hidden>{SPOT_KINDS[s.kind].emoji}</span>{s.name} {s.famous && <Badge tone="ai">⭐ Kultowe</Badge>}</p>
            <p className="flex flex-wrap gap-x-2 text-xs text-muted">
              <span>{SPOT_KINDS[s.kind].label}</span>
              {s.cuisine && <span>· {s.cuisine}</span>}
              {s.address && <span>· {s.address}</span>}
              <span title="Szacunek wg typu lokalu i poziomu cen w kraju">· {perPersonLabel(trip, costFromSpotKind(trip, s.kind))}</span>
            </p>
            {s.openingHours && <p className="truncate text-[11px] text-muted">🕒 {s.openingHours}</p>}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <AddToPlan trip={trip} update={update} candidate={{ title: s.name, lat: s.lat, lng: s.lng, category: "food", notes: describeSpot(s), location: s.address, openingHours: s.openingHours, estimatedCost: costFromSpotKind(trip, s.kind), duration: s.kind === "cafe" || s.kind === "sweet" || s.kind === "street" ? 40 : undefined, time: s.kind === "bar" ? "21:00" : s.kind === "cafe" || s.kind === "sweet" ? "16:00" : undefined }} />
              <ShowOnMap onClick={() => onShowOnMap({ lat: s.lat, lng: s.lng, label: s.name })} />
              <LinkChips links={[...placeLinks(s.name, trip.destination, s), ...(s.website ? [{ label: "Strona", url: s.website }] : [])]} />
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

// ---------- Wspólne ----------

export function Loading({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-2 rounded-2xl border border-line bg-panel px-4 py-6 text-sm text-muted">
      <Loader2 className="size-4 animate-spin" /> {text}
    </div>
  );
}

export function Failed({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-line-strong px-4 py-5 text-sm text-muted">
      <span>{text}</span>
      <Button size="sm" icon={<RefreshCw className="size-3.5" />} onClick={onRetry}>Spróbuj ponownie</Button>
    </div>
  );
}

export function AiNote({ text }: { text: string }) {
  return (
    <p className="flex items-start gap-1.5 text-[11px] text-muted"><Sparkles className="mt-0.5 size-3 shrink-0 text-ai" /> <RichText text={text} /></p>
  );
}
