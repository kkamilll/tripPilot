"use client";

import { AlertTriangle, BookmarkPlus, Bus, Crosshair, ExternalLink, Globe, KeyRound, Loader2, Phone, Plane, RefreshCw, ShieldAlert, Smartphone, Sparkles, Ticket } from "lucide-react";
import React, { useState } from "react";
import { LinkChips } from "@/components/PlaceBits";
import { Failed, Loading } from "@/components/tabs/DiscoverTab";
import { Badge, Button, Card, cx, Empty, Segmented } from "@/components/ui";
import { RichText } from "@/components/ui/RichText";
import { useToast } from "@/components/ui/Toast";
import { useAsync, type AsyncState } from "@/hooks/useAsync";
import type { TripUpdater } from "@/hooks/useTrips";
import { aiEnabled, describeError, providerName } from "@/lib/api/llm";
import { TRANSIT_MODES, transitSummary } from "@/lib/api/transit";
import { voyageGuide, type GuideSection, type VoyageGuide } from "@/lib/api/wikivoyage";
import { liveGuide, type LiveGuide, type LiveTopic } from "@/lib/discover";
import { findCityTransit } from "@/lib/guide/cities";
import { countryCodeByName, countryInfo, MSZ_LINKS, UNIVERSAL_APPS, type AppInfo } from "@/lib/guide/countries";
import { uid } from "@/lib/util";
import type { AISettings, NoteItem, Trip } from "@/types/trip";

type View = "transport" | "safety" | "practical";

export function GuideTab({ trip, update, settings, onOpenSettings }: { trip: Trip; update: TripUpdater; settings: AISettings; onOpenSettings: () => void }) {
  const [view, setView] = useState<View>("transport");
  const voyage = useAsync(trip.locationVerified ? `voyage:${trip.destination}:${trip.centerLat},${trip.centerLng}` : null, () => voyageGuide(trip.centerLat, trip.centerLng, trip.destination));
  const cc = voyage.data?.countryCode ?? countryCodeByName(trip.country);
  const country = countryInfo(cc);
  const city = findCityTransit(trip.destination, trip.locationVerified ? { lat: trip.centerLat, lng: trip.centerLng } : undefined);

  if (!trip.locationVerified && !country && !city) {
    return (
      <Empty icon={<Crosshair className="size-5" />} title="Najpierw ustaw lokalizację podróży">
        W zakładce Mapa wyszukaj {trip.destination}. Wtedy zbiorę informacje o komunikacji, aplikacjach, zasadach i bezpieczeństwie.
      </Empty>
    );
  }

  return (
    <div className="space-y-4">
      <Segmented<View>
        value={view}
        onChange={setView}
        options={[
          { value: "transport", label: "🚇 Komunikacja" },
          { value: "safety", label: "⚠️ Na co uważać" },
          { value: "practical", label: "🧳 Praktyczne" },
        ]}
      />

      {view === "transport" && (
        <div className="space-y-4">
          {city && <CityTransitCard update={update} city={city} />}
          <AppsCard trip={trip} update={update} apps={[...(country?.transitApps ?? []), ...(country?.rideApps ?? [])]} countryName={country?.name} />
          {trip.locationVerified && <NetworkCard trip={trip} />}
          <LiveCard trip={trip} settings={settings} topic="transport" onOpenSettings={onOpenSettings} update={update} />
          <VoyageSections state={voyage} keys={["getAround", "getIn"]} />
        </div>
      )}

      {view === "safety" && (
        <div className="space-y-4">
          {country && (
            <Card className="p-4">
              <p className="mb-2 flex items-center gap-2 font-display text-base font-semibold"><Phone className="size-4 text-bad" /> Numer alarmowy: <span className="text-bad">{country.emergency}</span></p>
              {(city?.watchOut.length ?? 0) + country.scams.length > 0 && (
                <>
                  <p className="mb-1.5 mt-3 flex items-center gap-1.5 text-sm font-semibold"><AlertTriangle className="size-4 text-warn" /> Typowe pułapki</p>
                  <ul className="space-y-1 text-sm text-ink-2">{[...(city?.watchOut ?? []), ...country.scams].map((t) => <li key={t}>• {t}</li>)}</ul>
                </>
              )}
              {country.rules.length > 0 && (
                <>
                  <p className="mb-1.5 mt-3 flex items-center gap-1.5 text-sm font-semibold"><ShieldAlert className="size-4 text-brand" /> Zasady i mandaty</p>
                  <ul className="space-y-1 text-sm text-ink-2">{country.rules.map((t) => <li key={t}>• {t}</li>)}</ul>
                </>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <SaveNotes update={update} label="Zapisz w notatkach" notes={[{ title: `Na co uważać: ${trip.destination}`, content: [`Numer alarmowy: ${country.emergency}`, ...(city?.watchOut ?? []), ...country.scams, ...country.rules].map((x) => `• ${x}`).join("\n") }]} />
              </div>
            </Card>
          )}
          <LiveCard trip={trip} settings={settings} topic="safety" onOpenSettings={onOpenSettings} update={update} />
          <VoyageSections state={voyage} keys={["staySafe", "respect"]} countryKeys={["staySafe", "respect"]} />
          <Card className="p-4">
            <p className="mb-2 text-sm font-semibold">Oficjalne ostrzeżenia</p>
            <LinkChips links={MSZ_LINKS.map((l) => ({ label: l.label, url: l.url }))} />
          </Card>
        </div>
      )}

      {view === "practical" && (
        <div className="space-y-4">
          {country ? (
            <Card className="p-4">
              <p className="mb-3 font-display text-base font-semibold">{country.name}: najważniejsze informacje</p>
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <Fact label="🛂 Wjazd" value={country.entry} />
                <Fact label="📞 Numer alarmowy" value={country.emergency} />
                <Fact label="🔌 Gniazdka" value={`${country.plugs}. ${country.adapter ? "Potrzebna przejściówka." : "Polskie wtyczki pasują."}`} />
                <Fact label="🚰 Woda z kranu" value={country.tapWater === "tak" ? "Pitna." : country.tapWater === "raczej tak" ? "Zwykle pitna — sprawdź lokalnie." : "Niepitna — kupuj butelkowaną."} />
                <Fact label="💶 Pieniądze" value={country.money} />
                <Fact label="🍽️ Napiwki" value={country.tipping} />
                <Fact label="📱 Roaming i zdrowie" value={country.eu ? "UE/EOG: roaming jak w Polsce, działa karta EKUZ." : "Poza UE: roaming może być drogi (rozważ eSIM), EKUZ nie działa — wykup ubezpieczenie."} />
              </dl>
              <div className="mt-4">
                <SaveNotes
                  update={update}
                  label="Zapisz w notatkach"
                  notes={[{ title: `Praktyczne: ${country.name}`, content: [`Wjazd: ${country.entry}`, `Numer alarmowy: ${country.emergency}`, `Gniazdka: ${country.plugs}${country.adapter ? " (przejściówka)" : ""}`, `Woda: ${country.tapWater}`, `Pieniądze: ${country.money}`, `Napiwki: ${country.tipping}`].join("\n") }]}
                />
              </div>
            </Card>
          ) : (
            <Card className="p-4 text-sm text-muted">Nie mam jeszcze redakcyjnych informacji o tym kraju — poniżej przewodnik z Wikivoyage{aiEnabled(settings) ? " i aktualne informacje z sieci w zakładce „Na co uważać”" : ""}.</Card>
          )}
          <VoyageSections state={voyage} keys={["eat", "drink"]} countryKeys={["money", "health"]} />
          <p className="text-[11px] text-muted">Informacje redakcyjne TripPilot (stan na 2026). Przepisy, wizy i ceny się zmieniają — przed wyjazdem sprawdź stronę MSZ.</p>
        </div>
      )}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-sunken px-3 py-2.5">
      <dt className="text-xs font-semibold text-muted">{label}</dt>
      <dd className="mt-0.5 text-ink-2">{value}</dd>
    </div>
  );
}

function CityTransitCard({ update, city }: { update: TripUpdater; city: NonNullable<ReturnType<typeof findCityTransit>> }) {
  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-2 font-display text-base font-semibold"><Bus className="size-4 text-brand" /> Komunikacja: {city.name}</p>
          <p className="text-xs text-muted">{city.operator}</p>
        </div>
        {city.website && <LinkChips links={[{ label: "Strona przewoźnika", url: city.website }]} />}
      </div>
      <div className="space-y-3 text-sm">
        <Block icon={<Smartphone className="size-4" />} title="Aplikacje">
          <ul className="space-y-1">{city.apps.map((a) => <li key={a.name}>• <strong className="font-semibold text-ink">{a.name}</strong> — {a.what}</li>)}</ul>
        </Block>
        <Block icon={<Ticket className="size-4" />} title="Bilety">
          <ul className="space-y-1">{city.tickets.map((t) => <li key={t}>• {t}</li>)}</ul>
        </Block>
        {city.airport && (
          <Block icon={<Plane className="size-4" />} title="Z lotniska do centrum">
            <p>{city.airport}</p>
          </Block>
        )}
        {city.watchOut.length > 0 && (
          <Block icon={<AlertTriangle className="size-4 text-warn" />} title="Uważaj">
            <ul className="space-y-1">{city.watchOut.map((t) => <li key={t}>• {t}</li>)}</ul>
          </Block>
        )}
      </div>
      <div className="mt-3">
        <SaveNotes
          update={update}
          label="Zapisz w notatkach"
          notes={[{ title: `Komunikacja: ${city.name}`, content: [`Przewoźnik: ${city.operator}`, ...city.apps.map((a) => `Aplikacja: ${a.name} — ${a.what}`), ...city.tickets, ...(city.airport ? [`Lotnisko: ${city.airport}`] : []), ...city.watchOut.map((w) => `Uwaga: ${w}`)].map((x) => `• ${x}`).join("\n"), link: city.website }]}
        />
      </div>
      <p className="mt-2 text-[11px] text-muted">Ceny biletów się zmieniają — aktualne sprawdzisz na stronie przewoźnika lub w „Aktualne informacje z sieci” poniżej.</p>
    </Card>
  );
}

function Block({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{icon} {title}</p>
      <div className="text-ink-2">{children}</div>
    </div>
  );
}

function AppsCard({ trip, update, apps, countryName }: { trip: Trip; update: TripUpdater; apps: AppInfo[]; countryName?: string }) {
  const all = [...apps, ...UNIVERSAL_APPS];
  return (
    <Card className="p-4">
      <p className="mb-2 flex items-center gap-2 font-display text-base font-semibold"><Smartphone className="size-4 text-brand" /> Aplikacje do zainstalowania przed wyjazdem</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {all.map((a, i) => (
          <div key={a.name + i} className="rounded-xl bg-sunken px-3 py-2">
            <p className="text-sm font-medium text-ink">
              {a.name} {i < apps.length && countryName && <Badge tone="brand">{countryName}</Badge>}
            </p>
            <p className="text-xs text-muted">{a.what}</p>
          </div>
        ))}
      </div>
      <div className="mt-3">
        <SaveNotes update={update} label="Zapisz listę aplikacji" notes={[{ title: `Aplikacje: ${trip.destination}`, content: all.map((a) => `• ${a.name} — ${a.what}`).join("\n") }]} />
      </div>
    </Card>
  );
}

function NetworkCard({ trip }: { trip: Trip }) {
  const { data, loading, error, reload } = useAsync(`transit:${trip.centerLat},${trip.centerLng}`, () => transitSummary(trip.centerLat, trip.centerLng));
  if (loading) return <Loading text="Sprawdzam sieć komunikacji w OpenStreetMap…" />;
  if (error) return <Failed text="Nie udało się pobrać linii komunikacji (serwer OpenStreetMap jest zajęty)." onRetry={reload} />;
  if (!data?.modes.length) return null;
  return (
    <Card className="p-4">
      <p className="mb-1 font-display text-base font-semibold">Sieć komunikacji w centrum</p>
      <p className="mb-3 text-xs text-muted">Linie przejeżdżające w promieniu 4 km od centrum (OpenStreetMap).{data.operators.length ? ` Przewoźnicy: ${data.operators.join(", ")}.` : ""}</p>
      <div className="space-y-2.5">
        {data.modes.map((m) => (
          <div key={m.mode}>
            <p className="text-sm font-medium text-ink">{TRANSIT_MODES[m.mode].emoji} {TRANSIT_MODES[m.mode].label} <span className="text-xs font-normal text-muted">· {m.count} {m.count === 1 ? "linia" : m.count < 5 ? "linie" : "linii"}</span></p>
            {["subway", "light_rail", "tram", "monorail", "funicular", "ferry"].includes(m.mode) && (
              <div className="mt-1 flex flex-wrap gap-1">
                {m.lines.slice(0, 24).map((l) => (
                  <span key={l.ref} className="rounded-md px-1.5 py-0.5 text-[11px] font-semibold" style={l.colour ? { background: l.colour, color: contrast(l.colour) } : undefined} title={l.name}>
                    <span className={cx(!l.colour && "rounded-md bg-chip px-1.5 py-0.5 text-ink-2")}>{l.ref}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      <p className="mt-3 text-[11px] text-muted">Stacje zobaczysz na Mapie (warstwa „Komunikacja”).</p>
    </Card>
  );
}

function contrast(hex: string): string {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? "#111" : "#fff";
}

const LIVE_TITLES: Record<LiveTopic, string> = {
  transport: "Aktualne bilety, ceny i aplikacje z sieci",
  safety: "Aktualne ostrzeżenia, oszustwa i przepisy z sieci",
  stay: "Gdzie najlepiej spać? Okolice, ceny i polecane noclegi z sieci",
};
const LIVE_NOTE: Record<LiveTopic, string> = { transport: "Komunikacja", safety: "Bezpieczeństwo", stay: "Gdzie spać" };

export function LiveCard({ trip, settings, topic, onOpenSettings, update }: { trip: Trip; settings: AISettings; topic: LiveTopic; onOpenSettings: () => void; update: TripUpdater }) {
  const [state, setState] = useState<{ busy: boolean; data?: LiveGuide; error?: string }>({ busy: false });
  const live = aiEnabled(settings);
  const title = LIVE_TITLES[topic];

  async function run() {
    setState({ busy: true });
    try {
      setState({ busy: false, data: await liveGuide(trip, settings, topic) });
    } catch (e) {
      setState({ busy: false, error: describeError(e) });
    }
  }

  return (
    <Card className="border-ai/30 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink"><Globe className="size-4 text-ai" /> {title}</p>
          <p className="text-xs text-muted">{live ? `${providerName(settings)} przeszuka internet i zbierze najświeższe informacje ze źródłami.` : `Działa z darmowym kluczem Gemini — AI przeszuka internet i ${topic === "stay" ? "poleci najlepsze okolice i noclegi z cenami" : "poda aktualne ceny i zasady"}.`}</p>
        </div>
        {live ? (
          <Button variant="ai" size="sm" disabled={state.busy} icon={state.busy ? <Loader2 className="size-3.5 animate-spin" /> : state.data ? <RefreshCw className="size-3.5" /> : <Sparkles className="size-3.5" />} onClick={run}>
            {state.data ? "Odśwież" : "Sprawdź"}
          </Button>
        ) : (
          <Button variant="ai" size="sm" icon={<KeyRound className="size-3.5" />} onClick={onOpenSettings}>Dodaj klucz</Button>
        )}
      </div>
      {state.busy && <p className="mt-2 text-xs text-muted">Szukam w sieci… to może potrwać do minuty.</p>}
      {state.error && <p className="mt-2 text-xs text-bad">Nie udało się: {state.error}.</p>}
      {state.data && (
        <div className="mt-3 space-y-2">
          <RichText text={state.data.text} className="text-sm leading-relaxed text-ink-2" />
          {state.data.sources.length > 0 && <LinkChips links={state.data.sources.map((s) => ({ label: s.title, url: s.url }))} />}
          <SaveNotes update={update} label="Zapisz w notatkach" notes={[{ title: `${LIVE_NOTE[topic]} (z sieci): ${trip.destination}`, content: state.data.text }]} />
        </div>
      )}
    </Card>
  );
}

export function VoyageSections({ state, keys, countryKeys = [] }: { state: AsyncState<VoyageGuide>; keys: GuideSection["key"][]; countryKeys?: GuideSection["key"][] }) {
  if (state.loading) return <Loading text="Pobieram przewodnik z Wikivoyage…" />;
  if (state.error) return <Failed text="Nie udało się pobrać przewodnika z Wikivoyage." onRetry={state.reload} />;
  const g = state.data;
  const city = (g?.city?.sections ?? []).filter((s) => keys.includes(s.key));
  const country = (g?.country?.sections ?? []).filter((s) => countryKeys.includes(s.key));
  if (!city.length && !country.length) return null;
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">Przewodnik Wikivoyage</p>
      {city.map((s) => <VoyageCard key={`c-${s.key}`} s={s} scope={g?.city?.title} />)}
      {country.map((s) => <VoyageCard key={`k-${s.key}`} s={s} scope={g?.country?.title} />)}
    </div>
  );
}

function VoyageCard({ s, scope }: { s: GuideSection; scope?: string }) {
  const [open, setOpen] = useState(false);
  const short = s.text.length > 900 && !open;
  return (
    <Card className="p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-ink">{s.title}{scope ? ` · ${scope}` : ""}</p>
        <span className="flex items-center gap-1.5">
          {s.lang === "en" && <Badge>po angielsku</Badge>}
          <a href={s.source} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-0.5 text-[11px] text-muted hover:text-ink">Wikivoyage <ExternalLink className="size-2.5" /></a>
        </span>
      </div>
      <RichText text={short ? `${s.text.slice(0, 900).replace(/\s+\S*$/, "")} …` : s.text} className="text-sm leading-relaxed text-ink-2" />
      {s.text.length > 900 && (
        <button type="button" className="mt-2 text-xs font-medium text-brand-ink hover:underline" onClick={() => setOpen(!open)}>
          {open ? "Zwiń" : "Czytaj całość"}
        </button>
      )}
    </Card>
  );
}

function SaveNotes({ update, label, notes }: { update: TripUpdater; label: string; notes: { title: string; content: string; link?: string }[] }) {
  const toast = useToast();
  return (
    <Button
      size="sm"
      icon={<BookmarkPlus className="size-3.5" />}
      onClick={() => {
        const items: NoteItem[] = notes.map((n) => ({ id: uid("note"), title: n.title.slice(0, 300), type: "note", content: n.content.slice(0, 4000), ...(n.link ? { link: n.link } : {}) }));
        update((t) => ({ ...t, notes: [...t.notes.filter((x) => !items.some((i) => i.title === x.title)), ...items] }));
        toast("Zapisano w notatkach (dostępne offline)");
      }}
    >
      {label}
    </Button>
  );
}
