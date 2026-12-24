import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EMPTY_PREFERENCES } from "@/lib/preferences";

vi.mock("@/app/trips/group-actions", () => ({ saveMyPreferences: vi.fn(async ({ preferences }) => ({ ok: true, data: { preferences } })) }));

const { GroupDialog } = await import("./group-dialog");

const travelers = [
  { userId: "me", name: "Faiz", preferences: EMPTY_PREFERENCES, source: "none" as const },
  { userId: "sam", name: "Sam", preferences: { ...EMPTY_PREFERENCES, diet: ["Vegan"], pace: "relaxed" as const }, source: "trip" as const },
];

describe("GroupDialog", () => {
  it("shows each traveller's preferences and how many have shared", () => {
    render(<GroupDialog demo={false} onClose={() => {}} travelers={travelers} tripCurrency="CAD" tripId="trip" viewerId="sam" />);
    expect(screen.getByText("1 of 2 travellers have shared preferences. Ask AI plans around everyone’s.", { exact: false })).toBeTruthy();
    expect(screen.getByText("Vegan")).toBeTruthy();
    expect(screen.getByText("No preferences yet")).toBeTruthy();
  });

  it("opens the form straight away for someone who hasn't shared yet", async () => {
    render(<GroupDialog demo={false} onClose={() => {}} travelers={travelers} tripCurrency="CAD" tripId="trip" viewerId="me" />);
    fireEvent.click(screen.getByRole("button", { name: "Vegetarian" }));
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    expect(await screen.findByText("Saved for this trip")).toBeTruthy();
    expect(screen.getAllByText("Vegetarian").length).toBeGreaterThan(0);
  });
});
