import { describe, expect, it } from "vitest";
// @ts-expect-error The style-spec bundle ships without types for this entry point.
import { validate } from "../../node_modules/mapbox-gl/dist/style-spec/index.es.js";
import { LEG_LAYERS, LEG_SOURCE, TRANSIT_LAYERS, legLayers, transitLayers } from "./map-layers";

describe("leg layers", () => {
  it("draws each line style from the leg source, with a label and a wide tap target on top", () => {
    const layers = legLayers();
    expect(layers.map((layer) => layer.id)).toEqual(Object.values(LEG_LAYERS));
    expect(layers.every((layer) => "source" in layer && layer.source === LEG_SOURCE)).toBe(true);
    expect(layers.find((layer) => layer.id === LEG_LAYERS.dashed)).toMatchObject({ filter: ["==", ["get", "style"], "dashed"] });
  });
});

describe("transit layers", () => {
  it("reads subway, tram and rail tracks and stations from the Streets source", () => {
    const layers = transitLayers("composite");
    expect(layers.map((layer) => layer.id)).toEqual(Object.values(TRANSIT_LAYERS));
    expect(layers.map((layer) => "source-layer" in layer ? layer["source-layer"] : null)).toEqual(["road", "transit_stop_label", "transit_stop_label"]);
    expect(JSON.stringify(layers[0])).toContain("subway");
    expect(layers.every((layer) => "source" in layer && layer.source === "composite")).toBe(true);
  });
});

describe("style validation", () => {
  it("passes Mapbox's own style validator", () => {
    const style = {
      version: 8,
      glyphs: "mapbox://fonts/mapbox/{fontstack}/{range}.pbf",
      sources: {
        composite: { type: "vector", url: "mapbox://mapbox.mapbox-streets-v8" },
        [LEG_SOURCE]: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
      },
      layers: [...transitLayers("composite"), ...legLayers()],
    };
    expect((validate(style) as { message: string }[]).map((error) => error.message)).toEqual([]);
  });
});
