import type { ExpressionSpecification, FilterSpecification, LayerSpecification } from "mapbox-gl";
import { LEG_INK, LEG_MUTED } from "@/lib/map-legs";

/**
 * Layer definitions for the trip map: the legs between day-plan stops, and the optional transit
 * layer that draws subway, tram and rail lines from Mapbox Streets (no extra provider or key).
 */

export const LEG_SOURCE = "trip-legs";
export const LEG_LAYERS = { casing: "trip-legs-casing", solid: "trip-legs-solid", dashed: "trip-legs-dashed", dotted: "trip-legs-dotted", label: "trip-legs-label", hit: "trip-legs-hit" } as const;

const width: ExpressionSpecification = ["interpolate", ["linear"], ["zoom"], 10, 2.5, 15, 5];
// Zoom expressions can't be nested inside arithmetic, so the white casing gets its own ramp (3px wider).
const casingWidth: ExpressionSpecification = ["interpolate", ["linear"], ["zoom"], 10, 5.5, 15, 8];

export function legLayers(dark = false): LayerSpecification[] {
  const text = dark ? "#f3ede6" : "#111111";
  const halo = dark ? "#21201f" : "#ffffff";
  const color: ExpressionSpecification = dark
    ? ["match", ["get", "color"], LEG_INK, text, LEG_MUTED, "#afb6bf", ["get", "color"]]
    : ["get", "color"];
  const line = (id: string, style: "solid" | "dashed" | "dotted", dasharray?: number[]): LayerSpecification => ({
    id,
    type: "line",
    source: LEG_SOURCE,
    filter: ["==", ["get", "style"], style],
    layout: { "line-cap": style === "dotted" ? "round" : "butt", "line-join": "round" },
    paint: { "line-color": color, "line-width": width, ...(dasharray ? { "line-dasharray": dasharray } : {}) },
  });
  return [
    { id: LEG_LAYERS.casing, type: "line", source: LEG_SOURCE, filter: ["!=", ["get", "kind"], "unplanned"], layout: { "line-join": "round" }, paint: { "line-color": halo, "line-width": casingWidth, "line-opacity": 0.9 } },
    line(LEG_LAYERS.solid, "solid"),
    line(LEG_LAYERS.dashed, "dashed", [2, 1.6]),
    line(LEG_LAYERS.dotted, "dotted", [0.1, 1.8]),
    {
      id: LEG_LAYERS.label,
      type: "symbol",
      source: LEG_SOURCE,
      filter: ["==", ["get", "labelled"], true],
      layout: { "symbol-placement": "line-center", "text-field": ["get", "label"], "text-size": 11, "text-font": ["DIN Pro Medium", "Arial Unicode MS Regular"], "text-allow-overlap": false },
      paint: { "text-color": text, "text-halo-color": halo, "text-halo-width": 1.6 },
    },
    // Wide and invisible, so a leg is easy to tap.
    { id: LEG_LAYERS.hit, type: "line", source: LEG_SOURCE, paint: { "line-color": "#000000", "line-opacity": 0, "line-width": 16 } },
  ];
}

export const TRANSIT_LAYERS = { lines: "transit-lines", stations: "transit-stations", stationLabels: "transit-station-labels" } as const;
/** Mapbox Streets v8 `road` types for tracks people ride, and their colours in the legend. */
export const TRANSIT_KINDS = [
  { label: "Subway / metro", types: ["subway"], color: "#d33a2c" },
  { label: "Tram / light rail", types: ["light_rail", "tram", "monorail"], color: "#2f6fdb" },
  { label: "Rail", types: ["rail", "narrow_gauge", "funicular"], color: "#6b6f76" },
] as const;
const STATION_MODES = ["metro_rail", "light_rail", "rail", "tram", "monorail"];

const rideableTrack: FilterSpecification = ["all",
  ["match", ["get", "class"], ["major_rail", "minor_rail"], true, false],
  ["match", ["get", "type"], TRANSIT_KINDS.flatMap((kind) => [...kind.types]), true, false],
];
const station: FilterSpecification = ["all", ["==", ["get", "stop_type"], "station"], ["match", ["get", "mode"], STATION_MODES, true, false]];
const trackColor: ExpressionSpecification = ["match", ["get", "type"], ...TRANSIT_KINDS.flatMap((kind) => [[...kind.types], kind.color]), "#6b6f76"] as unknown as ExpressionSpecification;

/** Subway, tram and rail lines with their stations, drawn from the given Mapbox Streets v8 source. */
export function transitLayers(source: string, dark = false): LayerSpecification[] {
  return [
    {
      id: TRANSIT_LAYERS.lines,
      type: "line",
      source,
      "source-layer": "road",
      filter: rideableTrack,
      layout: { "line-join": "round", "line-cap": "round" },
      paint: {
        "line-color": trackColor,
        "line-width": ["interpolate", ["linear"], ["zoom"], 9, ["match", ["get", "type"], "subway", 1.4, 0.8], 15, ["match", ["get", "type"], "subway", 4, 2.2]],
        "line-opacity": 0.85,
      },
    },
    {
      id: TRANSIT_LAYERS.stations,
      type: "circle",
      source,
      "source-layer": "transit_stop_label",
      minzoom: 11,
      filter: station,
      paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 2.5, 16, 5], "circle-color": "#ffffff", "circle-stroke-width": 1.5, "circle-stroke-color": ["match", ["get", "mode"], "metro_rail", "#d33a2c", "rail", "#6b6f76", "#2f6fdb"] },
    },
    {
      id: TRANSIT_LAYERS.stationLabels,
      type: "symbol",
      source,
      "source-layer": "transit_stop_label",
      minzoom: 13,
      filter: station,
      layout: { "text-field": ["get", "name"], "text-size": 10.5, "text-offset": [0, 0.9], "text-anchor": "top", "text-optional": true, "text-font": ["DIN Pro Medium", "Arial Unicode MS Regular"] },
      paint: { "text-color": dark ? "#f3ede6" : "#3a3f45", "text-halo-color": dark ? "#21201f" : "#ffffff", "text-halo-width": 1.4 },
    },
  ];
}
