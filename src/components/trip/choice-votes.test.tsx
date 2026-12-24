import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ChoiceVoteButton, ChoiceVotesProvider } from "./choice-votes";

describe("ChoiceVoteButton", () => {
  it("shows the count, marks the viewer's vote and the group favourite", () => {
    render(
      <ChoiceVotesProvider value={{ votes: { p1: [{ userId: "me", name: "Faiz" }, { userId: "sam", name: "Sam" }] }, viewerId: "me", onToggle: () => {}, leaders: new Set(["p1"]) }}>
        <ChoiceVoteButton placeId="p1" placeName="Katz's" />
      </ChoiceVotesProvider>,
    );
    const button = screen.getByRole("button", { name: "Remove your vote for Katz's, 2 votes" });
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(button.getAttribute("title")).toBe("Votes: Faiz, Sam");
    expect(screen.getByText("Group favourite")).toBeTruthy();
  });

  it("toggles through the provider and is disabled without one", () => {
    const onToggle = vi.fn();
    const { unmount } = render(
      <ChoiceVotesProvider value={{ votes: {}, viewerId: "me", onToggle }}>
        <ChoiceVoteButton placeId="p2" placeName="Russ & Daughters" />
      </ChoiceVotesProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Vote for Russ & Daughters" }));
    expect(onToggle).toHaveBeenCalledWith("p2");
    unmount();
    render(<ChoiceVoteButton placeId="p2" placeName="Russ & Daughters" />);
    expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(true);
  });
});
