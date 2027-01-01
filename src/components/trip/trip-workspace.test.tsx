import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { describe, expect, it, vi } from "vitest";
import { TripWorkspace } from "@/components/trip/trip-workspace";
import { demoPlaces, demoTrips } from "@/lib/demo-data";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/app/trips/actions", () => ({}));
vi.mock("@/app/trips/group-actions", () => ({}));
vi.mock("@/lib/assistant/actions", () => ({}));

describe("Day Plan map", () => {
  it("renumbers pins and redraws route legs as stops move and are removed", () => {
    const startDate = "2026-04-12";
    const trip = { ...demoTrips[0], startDate, flights: [], hotels: [], places: demoPlaces.filter((place) => place.plannedDate === startDate) };
    const client = new QueryClient();
    const { container } = render(
      <QueryClientProvider client={client}>
        <TripWorkspace trip={trip} />
      </QueryClientProvider>,
    );

    const pin = (name: string) => screen.getByRole("button", { name: new RegExp(`^Select ${name},`) });
    const row = (name: string) => screen.getByRole("article", { name: `Show ${name} on the map` });
    const legs = () => within(screen.getByRole("list", { name: "Legs between stops" }))
      .getAllByRole("listitem").map((item) => item.textContent);
    const lines = () => [...container.querySelectorAll(".workspace-route path")].map((path) => path.getAttribute("d"));
    function remove(name: string) {
      fireEvent.keyDown(within(row(name)).getByRole("button", { name: `Options for ${name}` }), { key: "Enter" });
      fireEvent.click(screen.getByRole("menuitem", { name: "Remove place" }));
    }

    const originalLines = lines();
    expect(originalLines).toHaveLength(2);
    expect(pin("Chelsea Market")).toHaveTextContent("1");
    expect(legs()).toEqual([
      "Chelsea Market → Balthazar: No ride planned yet",
      "Balthazar → 14 St – 8 Av Station: No ride planned yet",
    ]);

    fireEvent.dragStart(row("Balthazar"));
    fireEvent.dragOver(row("Chelsea Market"));
    fireEvent.drop(row("Chelsea Market"));
    expect(pin("Balthazar")).toHaveTextContent("1");
    expect(pin("Chelsea Market")).toHaveTextContent("2");
    expect(legs()).toEqual([
      "Balthazar → Chelsea Market: No ride planned yet",
      "Chelsea Market → 14 St – 8 Av Station: No ride planned yet",
    ]);
    expect(lines()).not.toEqual(originalLines);

    remove("Chelsea Market");
    expect(screen.queryByRole("button", { name: /^Select Chelsea Market,/ })).toBeNull();
    expect(pin("14 St – 8 Av Station")).toHaveTextContent("2");
    expect(legs()).toEqual(["Balthazar → 14 St – 8 Av Station: No ride planned yet"]);
    expect(lines()).toHaveLength(1);

    remove("Balthazar");
    expect(pin("14 St – 8 Av Station")).toHaveTextContent("1");
    expect(lines()).toHaveLength(0);
  });
});
