"use client";

/** Wpisy pamiętnika użytkownika i dane EXIF ich zdjęć (data, GPS). */
import { useCallback, useEffect, useState } from "react";
import { api, errorMessage } from "@/hooks/api";
import type { DiaryEntry, PhotoMeta } from "@/types/trip";

const byDate = (a: DiaryEntry, b: DiaryEntry) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);

export function useDiary() {
  const [entries, setEntries] = useState<DiaryEntry[] | null>(null);
  const [photos, setPhotos] = useState<Record<string, PhotoMeta>>({});
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    try {
      const r = await api<{ entries: DiaryEntry[]; photos: Record<string, PhotoMeta> }>("/api/diary");
      setEntries(r.entries);
      setPhotos(r.photos ?? {});
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const upsert = useCallback((entry: DiaryEntry, meta: Record<string, PhotoMeta> = {}) => {
    setEntries((list) => [entry, ...(list ?? []).filter((x) => x.id !== entry.id)].sort(byDate));
    setPhotos((p) => ({ ...p, ...meta }));
  }, []);

  const remove = useCallback(async (id: string) => {
    await api(`/api/diary/${encodeURIComponent(id)}`, { method: "DELETE" });
    setEntries((list) => list?.filter((x) => x.id !== id) ?? null);
  }, []);

  return { entries, photos, error, reload, upsert, remove };
}
