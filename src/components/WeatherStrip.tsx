"use client";

import { CloudSun } from "lucide-react";
import React, { useEffect, useState } from "react";
import { describeWeather, forecastWindow, getForecast, weatherHint, type DayForecast } from "@/lib/api/weather";
import { daysUntil, parseDate } from "@/lib/util";
import type { Trip } from "@/types/trip";

export function WeatherStrip({ trip }: { trip: Trip }) {
  const [state, setState] = useState<{ key: string; days: DayForecast[] | null; error?: boolean }>({ key: "", days: null });
  const win = forecastWindow(trip.startDate, trip.endDate);
  const key = `${trip.centerLat},${trip.centerLng},${trip.startDate},${trip.endDate}`;
  const canFetch = !!trip.locationVerified && !!win;

  useEffect(() => {
    if (!canFetch) return;
    let alive = true;
    getForecast(trip.centerLat, trip.centerLng, trip.startDate, trip.endDate)
      .then((days) => alive && setState({ key, days }))
      .catch(() => alive && setState({ key, days: [], error: true }));
    return () => {
      alive = false;
    };
  }, [canFetch, key, trip.centerLat, trip.centerLng, trip.startDate, trip.endDate]);

  let message: string | null = null;
  if (!trip.startDate) message = "Dodaj daty wyjazdu, żeby zobaczyć prognozę.";
  else if (!trip.locationVerified) message = "Ustaw lokalizację w zakładce Mapa, żeby zobaczyć prognozę.";
  else if (!win) {
    const n = daysUntil(trip.startDate);
    message = n !== null && n > 0 ? `Prognoza pojawi się ok. 16 dni przed wyjazdem (za ${n - 15} dni).` : "Wyjazd już się odbył.";
  }

  const days = state.key === key ? state.days : null;
  const hint = days ? weatherHint(days) : null;

  return (
    <div>
      <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
        <CloudSun className="size-4 text-brand" /> Pogoda
      </div>
      {message ? (
        <p className="text-sm text-muted">{message}</p>
      ) : !days ? (
        <div className="flex gap-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-[76px] w-16 animate-pulse rounded-xl bg-chip" />
          ))}
        </div>
      ) : state.error ? (
        <p className="text-sm text-muted">Nie udało się pobrać prognozy.</p>
      ) : (
        <>
          <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
            {days.map((d) => {
              const w = describeWeather(d.code);
              const date = parseDate(d.date)!;
              return (
                <div key={d.date} title={w.label} className="w-16 shrink-0 rounded-xl bg-sunken px-2 py-2 text-center">
                  <div className="text-[10px] font-medium uppercase text-muted">
                    {date.toLocaleDateString("pl-PL", { weekday: "short" })} {date.getDate()}
                  </div>
                  <div className="my-0.5 text-xl leading-none">{w.emoji}</div>
                  <div className="text-xs font-semibold text-ink">{d.tMax}°</div>
                  <div className="text-[10px] text-muted">{d.tMin}°{d.rain !== null && d.rain >= 30 ? ` · ${d.rain}%` : ""}</div>
                </div>
              );
            })}
          </div>
          {hint && <p className="mt-2 text-xs text-muted first-letter:uppercase">{hint}</p>}
        </>
      )}
      <p className="mt-1 text-[10px] text-muted">Dane: Open-Meteo</p>
    </div>
  );
}
