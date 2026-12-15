import { expect, it } from "vitest";
import { stamp } from "./research";
import {
  parsePaths,
  highlights,
  appendPaths,
  duplicate,
  pathTo,
  summary,
  subtree,
  treeSchema,
  type Option,
} from "./plan";
const flight: Option = {
  kind: "Flight",
  title: "YYZ → LHR",
  currency: "CAD",
  amount: 480,
  start: "2027-05-10",
  end: "2027-05-11",
  time: "22:00",
  arrival: "10:00",
  minutes: 420,
};
const nodes = appendPaths([], null, [
  [flight, { kind: "Transit", title: "Train", start: "2027-05-11", time: "09:00", amount: 40, currency: "GBP" }],
  [flight],
]);
it("isolates branches and rewires copies", () => {
  const copies = duplicate(nodes, nodes[0].id);
  expect(pathTo([...nodes, ...copies], copies[1].id)).toEqual(copies);
  expect(subtree(nodes, nodes[0].id)).toEqual(nodes.slice(0, 2));
  expect(treeSchema.safeParse(nodes.slice(1)).success).toBe(false);
  expect(treeSchema.safeParse([...nodes, nodes[0]]).success).toBe(false);
});
it("keeps currencies separate and flags a connection before landing", () => {
  expect(summary(nodes.slice(0, 2), "2027-05-10", "2027-05-14")).toMatchObject({
    days: 2,
    remaining: 3,
    cost: "CAD 480.00 + GBP 40.00",
    minutes: 420,
    missingTime: 1,
    warnings: ["Train overlaps an earlier stop"],
  });
});
it("rejects unsafe sources and reversed dates", () => {
  for (const patch of [{ source: "javascript:alert(1)" }, { end: "2027-05-09" }])
    expect(treeSchema.safeParse([{ ...nodes[0], ...patch }]).success).toBe(false);
});

it("rolls an overnight timetable into the new year", () => {
  expect(stamp("2026-12-31", 1510)).toEqual(["2027-01-01", "01:10"]);
});
it("requires attribution for imported prices and ignores injected ids", () => {
  expect(() => parsePaths(JSON.stringify([[flight]]))).toThrow();
  const input = { ...flight, id: "ignored", source: "https://example.org", checked: "2026-12-15" };
  expect(parsePaths(JSON.stringify([[input]]))[0][0]).not.toHaveProperty("id");
});
it("never ranks an incomplete or mixed-currency price as cheapest", () => {
  const base = nodes[0];
  const paths = [[base], [{ ...base, amount: 500 }], [{ ...base, amount: undefined }]];
  expect(highlights(paths, "", "")).toEqual(["Lowest complete price", "", ""]);
  expect(highlights([...paths, [{ ...base, currency: "EUR" }]], "", "")).toEqual(["", "", "", ""]);
});
