"use client";

import { Sparkles } from "lucide-react";
import Link from "next/link";
import React, { useEffect, useState } from "react";
import { api } from "@/hooks/api";

export type AiState = { configured: boolean; canEdit: boolean } | null;

export function useAiStatus(): AiState {
  const [ai, setAi] = useState<AiState>(null);
  useEffect(() => {
    api<{ configured: boolean; canEdit: boolean }>("/api/settings/ai").then(setAi, () => setAi({ configured: false, canEdit: false }));
  }, []);
  return ai;
}

export function AiBanner({ ai }: { ai: AiState }) {
  if (!ai || ai.configured) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-ai/30 bg-ai-soft px-4 py-3 text-sm">
      <Sparkles className="size-5 shrink-0 text-ai" />
      <p className="min-w-0 flex-1 text-ink-2">
        {ai.canEdit
          ? "AI nie jest jeszcze włączone. Wklej darmowy klucz Gemini, a TripPilot ułoży kompletny plan każdego dnia."
          : "AI nie jest włączone na tym serwerze. Poproś administratora o dodanie klucza Gemini. Plan możesz układać ręcznie."}
      </p>
      {ai.canEdit && (
        <Link href="/settings#ai" className="rounded-xl bg-ai px-3 py-1.5 text-sm font-medium text-white hover:brightness-110">
          Włącz AI
        </Link>
      )}
    </div>
  );
}
