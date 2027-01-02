import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TripWorkspace } from "@/components/trip/trip-workspace";
import { demoTrips } from "@/lib/demo-data";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/app/trips/actions", () => ({}));
vi.mock("@/app/trips/group-actions", () => ({}));
vi.mock("@/lib/assistant/actions", () => ({}));

const scrollIntoView = vi.fn<HTMLElement["scrollIntoView"]>();
const scrollDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: scrollIntoView });
});

afterEach(() => {
  if (scrollDescriptor) Object.defineProperty(HTMLElement.prototype, "scrollIntoView", scrollDescriptor);
  else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  scrollIntoView.mockClear();
  vi.unstubAllGlobals();
});

function show({ desktop = true, reducedMotion = false } = {}) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(min-width: 1100px)" ? desktop : query === "(prefers-reduced-motion: reduce)" && reducedMotion,
  }));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TripWorkspace trip={{ ...demoTrips[0], startDate: "2026-04-12", flights: [], hotels: [] }} />
    </QueryClientProvider>,
  );
}

function clickPin(name: string) {
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^Select ${name},`) }));
}

function expectHighlighted(name: string, behavior: ScrollBehavior = "smooth") {
  const row = screen.getByRole("article", { name: `Show ${name} on the map` });
  expect(row).toHaveClass("selected");
  expect(row).toHaveAttribute("aria-current", "true");
  expect(row).toHaveFocus();
  expect(scrollIntoView.mock.contexts.at(-1)).toBe(row);
  expect(scrollIntoView).toHaveBeenLastCalledWith({ behavior, block: "center" });
}

describe("Map place selection", () => {
  it("scrolls to the Day Plan stop and moves the highlight to the newest selection", () => {
    show();
    clickPin("Balthazar");
    expectHighlighted("Balthazar");

    clickPin("Chelsea Market");
    expectHighlighted("Chelsea Market");
    expect(screen.getByRole("article", { name: "Show Balthazar on the map" })).not.toHaveClass("selected");
  });

  it("reveals a saved place hidden by the category filter", () => {
    show({ reducedMotion: true });
    fireEvent.click(screen.getByRole("tab", { name: "Saved places" }));
    fireEvent.click(screen.getByRole("button", { name: "See", pressed: false }));
    expect(screen.queryByRole("article", { name: "Show Balthazar on the map" })).toBeNull();

    clickPin("Balthazar");
    expectHighlighted("Balthazar", "instant");
  });

  it("jumps to the highlighted stop from View details on mobile", () => {
    show({ desktop: false });
    fireEvent.click(screen.getByRole("tab", { name: "Map" }));
    clickPin("Balthazar");
    expect(screen.getByRole("tab", { name: "Map" })).toHaveAttribute("aria-selected", "true");
    expect(scrollIntoView).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Balthazar.*view details/i }));
    expect(screen.getByRole("tab", { name: "List" })).toHaveAttribute("aria-selected", "true");
    expectHighlighted("Balthazar");
  });
});
