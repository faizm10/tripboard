import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EMPTY_PREFERENCES } from "@/lib/preferences";

vi.mock("@/app/trips/group-actions", () => ({
  saveMyPreferences: vi.fn(async ({ preferences }) => ({ ok: true, data: { preferences } })),
  addDecision: vi.fn(),
  removeDecision: vi.fn(),
}));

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

describe("GroupDialog decisions", () => {
  it("lists decisions and lets the person who noted one reopen it", () => {
    render(
      <GroupDialog
        decisions={[{ id: "d1", text: "No flights before 8am", createdBy: "sam", createdByName: "Sam", createdAt: "2026-12-23T00:00:00Z" }, { id: "d2", text: "Kyoto gets 3 nights", createdBy: "me", createdByName: "Faiz", createdAt: "2026-12-23T00:00:00Z" }]}
        demo={false}
        onClose={() => {}}
        travelers={travelers}
        tripCurrency="CAD"
        tripId="trip"
        viewerId="sam"
      />,
    );
    expect(screen.getByText("No flights before 8am")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reopen: No flights before 8am" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reopen: Kyoto gets 3 nights" })).toBeNull();
  });
});
