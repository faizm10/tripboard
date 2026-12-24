import { describe, expect, it } from "vitest";
import { CATEGORY_ICON_NODES, categoryIconSvg } from "./category-icons";
import { PLACE_CATEGORIES } from "./types";

describe("category icons", () => {
  it("has a line icon for every place category", () => {
    for (const category of PLACE_CATEGORIES) expect(CATEGORY_ICON_NODES[category]?.length).toBeGreaterThan(0);
  });

  it("draws an inline SVG in the current colour at the requested size", () => {
    const svg = categoryIconSvg("Transit", 11);
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="11" height="11"')).toBe(true);
    expect(svg).toContain('stroke="currentColor"');
    expect(svg).toContain('<rect width="16" height="16" x="4" y="3" rx="2"/>');
    expect(svg).toContain('aria-hidden="true"');
  });

  it("parses as SVG with one element per shape", () => {
    const doc = new DOMParser().parseFromString(categoryIconSvg("Eat"), "image/svg+xml");
    expect(doc.querySelector("parsererror")).toBeNull();
    expect(doc.documentElement.children).toHaveLength(CATEGORY_ICON_NODES.Eat.length);
  });
});
