import { describe, expect, it } from "vitest";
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
