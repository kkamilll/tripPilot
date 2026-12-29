"use client";

/** Prognoza pogody na dni wyjazdu (Open-Meteo przez /api/weather, do 16 dni naprzód). */
import { CloudSun } from "lucide-react";
import React, { useEffect, useState } from "react";
import { api } from "@/hooks/api";
import { daysUntil, formatDay } from "@/lib/util";
import type { DayForecast, Trip } from "@/types/trip";

export function describeWeather(code: number): { emoji: string; label: string } {
  if (code === 0) return { emoji: "☀️", label: "Bezchmurnie" };
  if (code <= 2) return { emoji: "🌤️", label: "Częściowe zachmurzenie" };
  if (code === 3) return { emoji: "☁️", label: "Pochmurno" };
  if (code <= 48) return { emoji: "🌫️", label: "Mgła" };
  if (code <= 57) return { emoji: "🌦️", label: "Mżawka" };
  if (code <= 67) return { emoji: "🌧️", label: "Deszcz" };
  if (code <= 77) return { emoji: "❄️", label: "Śnieg" };
  if (code <= 82) return { emoji: "🌧️", label: "Przelotne opady" };
  if (code <= 86) return { emoji: "🌨️", label: "Przelotny śnieg" };
  return { emoji: "⛈️", label: "Burza" };
}

export function useForecast(trip: Trip | null): DayForecast[] {
  const [days, setDays] = useState<DayForecast[]>([]);
  const key = trip ? `${trip.lat},${trip.lng},${trip.startDate},${trip.endDate}` : "";
  useEffect(() => {
    if (!trip || trip.lat === null || trip.lng === null) return setDays([]);
    const end = daysUntil(trip.endDate);
    const start = daysUntil(trip.startDate);
    if (end === null || start === null || end < 0 || start > 15) return setDays([]);
    let alive = true;
    const params = new URLSearchParams({ lat: String(trip.lat), lng: String(trip.lng), from: trip.startDate, to: trip.endDate });
    api<{ days: DayForecast[] }>(`/api/weather?${params}`).then(
      (r) => alive && setDays(r.days),
      () => alive && setDays([])
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return days;
}

export function WeatherStrip({ forecast, trip }: { forecast: DayForecast[]; trip: Trip }) {
  const start = daysUntil(trip.startDate) ?? 0;
  if (!forecast.length) {
    if (start > 15 && (daysUntil(trip.endDate) ?? 0) >= 0)
      return (
        <p className="flex items-center gap-2 text-sm text-muted">
          <CloudSun className="size-4" /> Prognoza pogody pojawi się ok. 2 tygodnie przed wyjazdem.
        </p>
      );
    return null;
  }
  return (
    <div className="no-scrollbar flex gap-2 overflow-x-auto">
      {forecast.map((d) => {
        const w = describeWeather(d.code);
        return (
          <div key={d.date} className="min-w-[92px] shrink-0 rounded-2xl border border-line bg-panel px-3 py-2 text-center" title={w.label}>
            <p className="text-[11px] text-muted">{formatDay(d.date)}</p>
            <p className="text-xl leading-7">{w.emoji}</p>
            <p className="text-sm font-semibold">
              {d.tMax}° <span className="font-normal text-muted">{d.tMin}°</span>
            </p>
            {d.rain !== null && d.rain >= 30 && <p className="text-[11px] text-muted">💧 {d.rain}%</p>}
          </div>
        );
      })}
    </div>
  );
}
