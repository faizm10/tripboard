// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { fernbusTransitOptions } from "@/lib/planning/research";

afterEach(() => vi.unstubAllGlobals());

it("maps a Fernbus coach into a ride with no fare", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json([{ id: "FR-paris", name: "Paris", country: "FR" }]))
      .mockResolvedValueOnce(Response.json([{ id: "FR-lyon", name: "Lyon", country: "FR" }]))
      .mockResolvedValueOnce(
        Response.json({
          trips: [
            {
              depMin: 9 * 60,
              arrMin: 13 * 60 + 20,
              legs: [{ routeId: "N123", from: "Paris", to: "Lyon", mode: "bus" }],
            },
          ],
        }),
      ),
  );
  const result = await fernbusTransitOptions({
    from: "Paris, FR",
    to: "Lyon, FR",
    date: "2026-10-10",
    region: "eu",
    time: "",
  });
  expect(result.timedForTrip).toBe(true);
  expect(result.options[0]).toMatchObject({
    minutes: 260,
    departs: "09:00",
    arrives: "13:20",
    transfers: 0,
    steps: [{ kind: "ride", line: "N123", vehicle: "Bus", from: "Paris", to: "Lyon" }],
  });
  expect(result.options[0].fare).toBeUndefined();
});

it("says when a city is missing from the North American network", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json([])));
  await expect(
    fernbusTransitOptions({ from: "Paris, FR", to: "Lyon, FR", date: "2026-10-10", region: "us" }),
  ).rejects.toThrow("City not found in this network: Paris, FR");
});
