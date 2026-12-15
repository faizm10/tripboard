"use client";

import { useEffect, useMemo, useState } from "react";
import { FlightRoute, FlightRoutes, getAirportInfo } from "@/components/ui/flight";
import { Map } from "@/components/ui/map";

export type FlightArc = {
  from: string;
  to: string;
  id?: string;
};

const ROUTE_COLOR = "#ff6600";

function isKnownAirport(code: string) {
  return Boolean(code && /^[A-Za-z]{3}$/.test(code) && getAirportInfo(code));
}

export function validFlightArcs(arcs: FlightArc[]) {
  return arcs.filter((arc) => isKnownAirport(arc.from) && isKnownAirport(arc.to) && arc.from.toUpperCase() !== arc.to.toUpperCase());
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  return reduced;
}

function centerForArcs(arcs: FlightArc[]): [number, number] {
  const points = arcs.flatMap((arc) => {
    const from = getAirportInfo(arc.from);
    const to = getAirportInfo(arc.to);
    return [from, to].filter(Boolean).map((airport) => [airport!.longitude, airport!.latitude] as [number, number]);
  });
  if (!points.length) return [-40, 35];
  const lng = points.reduce((sum, [x]) => sum + x, 0) / points.length;
  const lat = points.reduce((sum, [, y]) => sum + y, 0) / points.length;
  return [lng, lat];
}

function zoomForArcs(arcs: FlightArc[]) {
  if (arcs.length <= 1) return 3.2;
  return 2.4;
}

/**
 * Compact MapLibre + flightcn great-circle preview. Used on the journey board
 * and in the flight dialog — not a replacement for the Mapbox place map.
 */
export function FlightArcMap({
  arcs,
  className = "",
  animate = false,
  showLabel = false,
}: {
  arcs: FlightArc[];
  className?: string;
  animate?: boolean;
  showLabel?: boolean;
}) {
  const routes = useMemo(() => validFlightArcs(arcs), [arcs]);
  const reducedMotion = usePrefersReducedMotion();
  const center = useMemo(() => centerForArcs(routes), [routes]);
  const zoom = useMemo(() => zoomForArcs(routes), [routes]);
  const shouldAnimate = animate && !reducedMotion;

  if (!routes.length) return null;

  return (
    <div className={`flight-arc-map${className ? ` ${className}` : ""}`}>
      <Map className="flight-arc-map-canvas" center={center} zoom={zoom} theme="light">
        {routes.length === 1 ? (
          <FlightRoute
            from={routes[0].from.toUpperCase()}
            to={routes[0].to.toUpperCase()}
            color={ROUTE_COLOR}
            width={2.5}
            opacity={0.9}
            showAirports
            showLabel={showLabel}
            hoverEffect={false}
            animate={shouldAnimate ? { duration: 5200, loop: true } : false}
          />
        ) : (
          <FlightRoutes
            routes={routes.map((route) => ({
              id: route.id ?? `${route.from}-${route.to}`,
              from: route.from.toUpperCase(),
              to: route.to.toUpperCase(),
            }))}
            color={ROUTE_COLOR}
            width={2.25}
            opacity={0.85}
            showAirports
            showLabel={showLabel}
            hoverEffect={false}
            animate={shouldAnimate ? { duration: 6500, loop: true } : false}
          />
        )}
      </Map>
    </div>
  );
}
