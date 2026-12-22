"use client";

import { CalendarDays, Loader2, LogOut, MapPin, UserPlus } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import React, { useEffect, useState } from "react";
import { AuthScreen } from "@/components/AuthScreen";
import { Button } from "@/components/ui";
import { useSession } from "@/hooks/useSession";
import { coverStyle } from "@/lib/catalog";
import { formatRange } from "@/lib/util";

interface Preview {
  id: string;
  title: string;
  destination: string;
  country: string;
  emoji: string;
  coverGradient: string;
  startDate: string;
  endDate: string;
  ownerName: string;
}

function InviteCard({ p }: { p: Preview }) {
  return (
    <div className="mt-8 overflow-hidden rounded-3xl border border-line bg-panel">
      <div className="relative h-28 p-5 text-white" style={{ background: coverStyle(p.coverGradient) }}>
        <span aria-hidden className="absolute -bottom-4 right-3 text-7xl opacity-25">{p.emoji}</span>
        <p className="text-sm text-white/85">{p.ownerName} zaprasza Cię do podróży</p>
        <p className="mt-1 truncate font-display text-2xl font-semibold">{p.emoji} {p.title}</p>
      </div>
      <div className="space-y-1 p-5 text-sm text-muted">
        <p className="flex items-center gap-1.5"><MapPin className="size-4" /> {p.destination}{p.country && p.country !== "Świat" ? `, ${p.country}` : ""}</p>
        {p.startDate && <p className="flex items-center gap-1.5"><CalendarDays className="size-4" /> {formatRange(p.startDate, p.endDate)}</p>}
      </div>
    </div>
  );
}

export default function InvitePage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const session = useSession();
  const [preview, setPreview] = useState<Preview | null | "invalid">(null);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/invite/${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (r) => (r.ok ? setPreview(((await r.json()) as { trip: Preview }).trip) : setPreview("invalid")))
      .catch(() => setPreview("invalid"));
  }, [token]);

  async function join() {
    setJoining(true);
    setError("");
    try {
      const res = await fetch(`/api/invite/${encodeURIComponent(token)}`, { method: "POST", cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as { tripId?: string; error?: string };
      if (!res.ok || !data.tripId) throw new Error(data.error || "Nie udało się dołączyć");
      router.replace(`/#trip=${encodeURIComponent(data.tripId)}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nie udało się dołączyć");
      setJoining(false);
    }
  }

  const s = session.state;
  if (preview === null || s.status === "loading")
    return (
      <div className="grid min-h-dvh place-items-center">
        <Loader2 className="size-6 animate-spin text-muted" />
      </div>
    );

  if (preview === "invalid")
    return (
      <div className="grid min-h-dvh place-items-center px-4 text-center">
        <div>
          <p className="font-display text-xl font-semibold">Zaproszenie jest nieważne</p>
          <p className="mt-1 text-sm text-muted">Link mógł zostać wyłączony albo zastąpiony nowym. Poproś właściciela podróży o aktualny.</p>
          <Link href="/" className="mt-4 inline-block text-sm font-medium text-brand-ink hover:underline">Przejdź do TripPilot</Link>
        </div>
      </div>
    );

  if (s.status !== "user")
    return (
      <AuthScreen
        onAuth={session.signedIn}
        initialMode="register"
        intro={
          <>
            <InviteCard p={preview} />
            <p className="mt-4 text-sm text-muted">Zaloguj się albo załóż konto, żeby dołączyć i planować razem.</p>
          </>
        }
      />
    );

  return (
    <div className="mx-auto max-w-lg px-4 py-10">
      <InviteCard p={preview} />
      {error && <p role="alert" className="mt-4 rounded-xl bg-bad/10 px-3 py-2 text-sm text-bad">{error}</p>}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">Zalogowano jako <b className="text-ink">{s.user.name}</b></p>
        <div className="flex gap-2">
          <Button variant="ghost" icon={<LogOut className="size-4" />} onClick={session.logout}>To nie ja</Button>
          <Button variant="primary" icon={joining ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4" />} disabled={joining} onClick={join}>
            Dołącz do podróży
          </Button>
        </div>
      </div>
    </div>
  );
}
