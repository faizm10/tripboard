import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/assistant/actions", () => ({ loadConnectedModels: vi.fn(), loadConversation: vi.fn(), loadTripConversations: vi.fn(), removeConversation: vi.fn() }));

const { TripAssistant } = await import("./trip-assistant");

const trip = { id: "demo", title: "Spring trip", destination: "Lisbon" } as React.ComponentProps<typeof TripAssistant>["trip"];

afterEach(cleanup);

function renderPanel() {
  const onClose = vi.fn();
  const { container } = render(<TripAssistant onAddPlaces={() => {}} onClose={onClose} open savedPlaceIds={new Set()} signedIn={false} trip={trip} />);
  return { onClose, backdrop: container.querySelector(".assistant-backdrop")! };
}

describe("TripAssistant backdrop", () => {
  it("closes the panel when tapped", () => {
    const { backdrop, onClose } = renderPanel();
    fireEvent.pointerDown(backdrop);
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("ignores the end of a tap that started somewhere else, like one that dismissed a menu", () => {
    const { backdrop, onClose } = renderPanel();
    fireEvent.click(backdrop);
    expect(onClose).not.toHaveBeenCalled();
  });
});
