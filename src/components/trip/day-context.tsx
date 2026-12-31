"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Clock } from "lucide-react";
import { describeWeather, formatTemperature, type DayHours } from "@/lib/day-context";

type Weather = { kind: "forecast" | "history" | "typical" | "none"; code?: number; high?: number; low?: number; rainChance?: number | null; rainMm?: number | null };

/** A one-line weather summary for a trip day, near the day's hotel or first stop. */
export function DayWeather({ coordinates, date }: { coordinates?: [number, number] | null; date: string }) {
  const [lng, lat] = coordinates ?? [];
  const weather = useQuery({
    queryKey: ["weather", lat?.toFixed(2), lng?.toFixed(2), date],
    queryFn: async () => (await fetch(`/api/weather?lat=${lat}&lng=${lng}&date=${date}`)).json() as Promise<Weather>,
    enabled: lat != null && lng != null,
    staleTime: 60 * 60 * 1000,
  });
  const data = weather.data;
  if (!data || data.kind === "none" || data.high == null || data.low == null) return null;
  const locale = typeof navigator === "undefined" ? "en" : navigator.language;
  const { icon, label } = describeWeather(data.code ?? -1);
  const temps = `${formatTemperature(data.high, locale)} / ${formatTemperature(data.low, locale)}`;
  const rain = data.kind === "forecast" ? (data.rainChance ? ` · ${data.rainChance}% rain` : "") : data.rainMm ? ` · ${Math.round(data.rainMm)} mm rain` : "";
  const prefix = data.kind === "typical" ? "Last year on this date: " : data.kind === "history" ? "Weather that day: " : "";
  return (
    <p className={`day-weather${data.kind === "typical" ? " typical" : ""}`} title={data.kind === "typical" ? "Forecasts start about two weeks before the day. Until then this shows the same date last year." : undefined}>
      <span aria-hidden="true">{icon}</span> {prefix}{label} · {temps}{rain}
    </p>
  );
}

/**
 * Whether a stop is open on the day it's planned. Hours load only when someone asks, because each new
 * place can cost a Google call. Shows nothing once the hours turn out to be unknown.
 */
export function PlaceHours({ date, placeId, placeName }: { date: string; placeId: string; placeName: string }) {
  const [revealed, setRevealed] = useState(false);
  const stop = useRef<HTMLElement | null>(null);
  const result = useRef<HTMLElement>(null);
  const known = Boolean(placeId) && !placeId.startsWith("demo-");
  const hours = useQuery({
    queryKey: ["hours", placeId, date],
    queryFn: async () => {
      const response = await fetch(`/api/places/${encodeURIComponent(placeId)}/hours?date=${date}`);
      if (!response.ok) throw new Error("Could not load opening hours.");
      return response.json() as Promise<DayHours>;
    },
    staleTime: 6 * 60 * 60 * 1000,
    enabled: revealed && known,
  });
  const answered = revealed && Boolean(hours.data);

  // The button is gone once there's an answer, so keyboard focus moves to the hours, or to the stop.
  useEffect(() => {
    if (answered && document.activeElement === document.body) (result.current ?? stop.current)?.focus({ preventScroll: true });
  }, [answered]);

  if (!known) return null;
  if (revealed && hours.data) {
    if (hours.data.status === "unknown") return null;
    return <small className={`place-hours ${hours.data.status}`} ref={result} tabIndex={-1}><Clock size={12} /> {hours.data.text}</small>;
  }

  const checking = revealed && hours.isFetching;
  function reveal(event: MouseEvent<HTMLButtonElement>) {
    // The stop around this button selects itself when clicked.
    event.preventDefault();
    event.stopPropagation();
    if (checking) return;
    stop.current = event.currentTarget.closest("article");
    if (hours.isError) void hours.refetch();
    setRevealed(true);
  }
  return (
    <button
      type="button"
      className="place-hours-reveal"
      aria-busy={checking}
      aria-label={checking ? `Checking… hours for ${placeName}` : `Hours for ${placeName}`}
      onClick={reveal}
    >
      <Clock size={11} aria-hidden="true" />{checking ? "Checking…" : "Hours"}
    </button>
  );
}
