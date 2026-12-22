"use client";

import { ArrowLeft, Backpack, BookHeart, CalendarDays, Compass, FileText, LayoutDashboard, LogOut, Map as MapIcon, Pencil, Share2, Signpost, Sparkles, Trash2, Users, Wallet } from "lucide-react";
import React, { useCallback, useEffect, useState } from "react";
import { Assistant, SettingsModal, type PendingPrompt } from "@/components/Assistant";
import type { MapFocus } from "@/components/PlaceBits";
import { ShareModal } from "@/components/ShareModal";
import { DiaryTab } from "@/components/tabs/DiaryTab";
import { BudgetTab } from "@/components/tabs/BudgetTab";
import { DiscoverTab } from "@/components/tabs/DiscoverTab";
import { GuideTab } from "@/components/tabs/GuideTab";
import { MapTab } from "@/components/tabs/MapTab";
import { NotesTab } from "@/components/tabs/NotesTab";
import { OverviewTab } from "@/components/tabs/OverviewTab";
import { PackingTab } from "@/components/tabs/PackingTab";
import { PlanTab } from "@/components/tabs/PlanTab";
import { Badge, Button, cx, IconButton } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import type { TripUpdater } from "@/hooks/useTrips";
import { aiEnabled, providerName } from "@/lib/api/llm";
import { findSpots } from "@/lib/api/overpass";
import { planAttractions } from "@/lib/planner/suggestions";
import { coverStyle, STATUSES, TRIP_TYPES } from "@/lib/catalog";
import { daysWord, formatRange, plural, tripDays, tripStatus } from "@/lib/util";
import type { AISettings, Trip, TripMeta, User } from "@/types/trip";

export type TabId = "overview" | "plan" | "discover" | "map" | "guide" | "budget" | "packing" | "notes" | "diary";

const TABS: { id: TabId; label: string; icon: React.ElementType }[] = [
  { id: "overview", label: "Przegląd", icon: LayoutDashboard },
  { id: "plan", label: "Plan", icon: CalendarDays },
  { id: "discover", label: "Odkrywaj", icon: Compass },
  { id: "map", label: "Mapa", icon: MapIcon },
  { id: "guide", label: "Przewodnik", icon: Signpost },
  { id: "budget", label: "Budżet", icon: Wallet },
  { id: "packing", label: "Pakowanie", icon: Backpack },
  { id: "notes", label: "Notatki", icon: FileText },
  { id: "diary", label: "Dziennik", icon: BookHeart },
];

export function TripView({
  trip,
  meta,
  user,
  update,
  refresh,
  settings,
  onSettings,
  onBack,
  onEdit,
  onDelete,
}: {
  trip: Trip;
  meta: TripMeta;
  user: User;
  update: TripUpdater;
  refresh: () => Promise<void>;
  settings: AISettings;
  onSettings: (s: AISettings) => void;
  onBack: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [tab, setTab] = useState<TabId>("overview");
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [pending, setPending] = useState<PendingPrompt | null>(null);
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const owner = meta.role === "owner";
  const people = 1 + meta.members.length;
  const toast = useToast();
  // Dane do planu pobieramy w tle od razu po otwarciu podróży (trafiają do pamięci podręcznej),
  // więc „Ułóż plan” zwykle nie musi już na nic czekać.
  useEffect(() => {
    if (!trip.locationVerified) return;
    const t = setTimeout(() => {
      planAttractions(trip).catch(() => {});
      findSpots(trip.centerLat, trip.centerLng, 2500).catch(() => {});
    }, 400);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip.locationVerified, trip.centerLat, trip.centerLng, trip.startDate, trip.endDate]);
  const status = STATUSES[tripStatus(trip)];

  const askAssistant = useCallback(
    (text: string) => {
      setPending({ tripId: trip.id, text, nonce: Date.now() });
      setAssistantOpen(true);
    },
    [trip.id]
  );

  const showOnMap = useCallback((f: Omit<MapFocus, "nonce">) => {
    setFocus({ ...f, nonce: Date.now() });
    setTab("map");
    window.scrollTo({ top: 0 });
  }, []);

  const go = useCallback((t: TabId) => {
    setFocus(null);
    setTab(t);
  }, []);

  return (
    <div className="flex min-h-dvh">
      <main className="min-w-0 flex-1">
        <div className="relative overflow-hidden text-white" style={{ background: coverStyle(trip.coverGradient) }}>
          <div aria-hidden className="pointer-events-none absolute -right-6 -top-10 select-none text-[11rem] leading-none opacity-15">{trip.emoji}</div>
          <div className="relative mx-auto max-w-5xl px-4 pb-5 pt-4 sm:px-6">
            <div className="flex items-center justify-between gap-2">
              <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-white/85 hover:bg-white/10 hover:text-white">
                <ArrowLeft className="size-4" /> Podróże
              </button>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowShare(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-white/85 hover:bg-white/10 hover:text-white"
                  title={owner ? "Zaproś znajomych do wspólnego planowania" : `Podróż udostępniona przez: ${meta.owner.name}`}
                >
                  <Share2 className="size-4" /> {people > 1 ? plural(people, ["osoba", "osoby", "osób"]) : "Udostępnij"}
                </button>
                <IconButton label="Edytuj podróż" onClick={onEdit} className="text-white/85 hover:bg-white/10 hover:text-white"><Pencil className="size-4" /></IconButton>
                <IconButton label={owner ? "Usuń podróż" : "Opuść podróż"} onClick={onDelete} className="text-white/85 hover:bg-white/10 hover:text-white">
                  {owner ? <Trash2 className="size-4" /> : <LogOut className="size-4" />}
                </IconButton>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0">
                <Badge className="mb-2 bg-white/15 text-white">{status.label}</Badge>
                <h1 className="font-display text-3xl font-semibold leading-tight sm:text-4xl">
                  <span className="mr-2">{trip.emoji}</span>
                  {trip.title}
                </h1>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/80">
                  <span>{trip.destination}{trip.country && trip.country !== "Świat" ? `, ${trip.country}` : ""}</span>
                  <span className="inline-flex items-center gap-1"><CalendarDays className="size-3.5" /> {formatRange(trip.startDate, trip.endDate)} · {daysWord(tripDays(trip))}</span>
                  <span className="inline-flex items-center gap-1"><Users className="size-3.5" /> {trip.travelers}</span>
                  <span>{TRIP_TYPES[trip.tripType].emoji} {TRIP_TYPES[trip.tripType].label}</span>
                </p>
              </div>
              {!assistantOpen && (
                <Button variant="secondary" className="border-white/25 bg-white/15 text-white hover:border-white/40 hover:text-white" icon={<Sparkles className="size-4" />} onClick={() => setAssistantOpen(true)}>
                  Asystent
                </Button>
              )}
            </div>
          </div>
        </div>

        <nav className="sticky top-0 z-[400] border-b border-line bg-bg/90 backdrop-blur">
          <div className="no-scrollbar mx-auto flex max-w-5xl gap-1 overflow-x-auto px-3 sm:px-5" role="tablist">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => go(t.id)}
                className={cx(
                  "relative flex shrink-0 items-center gap-1.5 px-3 py-3 text-sm font-medium transition-colors",
                  tab === t.id ? "text-ink after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-brand" : "text-muted hover:text-ink"
                )}
              >
                <t.icon className="size-4" /> {t.label}
              </button>
            ))}
          </div>
        </nav>

        <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6" key={tab}>
          <div className="anim-rise">
            {tab === "overview" && <OverviewTab trip={trip} ask={askAssistant} go={go} />}
            {tab === "plan" && <PlanTab trip={trip} update={update} ask={askAssistant} />}
            {tab === "discover" && <DiscoverTab trip={trip} update={update} settings={settings} onOpenSettings={() => setShowSettings(true)} onShowOnMap={showOnMap} />}
            {tab === "map" && <MapTab trip={trip} update={update} focus={focus} />}
            {tab === "guide" && <GuideTab trip={trip} update={update} settings={settings} onOpenSettings={() => setShowSettings(true)} />}
            {tab === "budget" && <BudgetTab trip={trip} update={update} ask={askAssistant} />}
            {tab === "packing" && <PackingTab trip={trip} update={update} />}
            {tab === "notes" && <NotesTab trip={trip} update={update} />}
            {tab === "diary" && <DiaryTab trip={trip} update={update} user={user} />}
          </div>
        </div>
      </main>

      {showShare && (
        <ShareModal
          trip={trip}
          meta={meta}
          user={user}
          refresh={refresh}
          onLeave={() => {
            setShowShare(false);
            onDelete();
          }}
          onClose={() => setShowShare(false)}
        />
      )}

      {showSettings && (
        <SettingsModal
          settings={settings}
          onClose={() => setShowSettings(false)}
          onSave={(s) => {
            onSettings(s);
            setShowSettings(false);
            toast(aiEnabled(s) ? `Włączono ${providerName(s)}` : s.placesKey ? "Zapisano klucz Google Places" : "Tryb offline");
          }}
        />
      )}

      {assistantOpen && (
        <>
          <div className="fixed inset-0 z-[890] bg-black/30 xl:hidden" onClick={() => setAssistantOpen(false)} aria-hidden />
          <aside className="anim-slide fixed inset-y-0 right-0 z-[900] w-full border-l border-line shadow-2xl sm:w-[420px] xl:sticky xl:top-0 xl:h-dvh xl:shrink-0 xl:shadow-none" aria-label="Asystent">
            <Assistant trip={trip} update={update} settings={settings} onSettings={onSettings} pending={pending} onClose={() => setAssistantOpen(false)} />
          </aside>
        </>
      )}
    </div>
  );
}
