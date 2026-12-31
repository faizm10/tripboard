import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ claimTripDraft: vi.fn(), reopenTripDraft: vi.fn(), dismissTripDraft: vi.fn() }));
vi.mock("@/app/trips/draft-actions", () => actions);
vi.mock("@/lib/assistant/actions", () => ({}));

import { TripDraftsDialog } from "./trip-drafts-dialog";

const draft = {
  id: "d1", appName: "Claude", sentBy: "Ana", createdAt: new Date().toISOString(), stale: true,
  changes: { summary: "Early start", places: [], dayNotes: [{ day: "2027-05-01", note: "Leave by 8" }], agenda: "", expenses: [] },
};
let root: Root;
let host: HTMLDivElement;
const onApply = vi.fn();
const onDecided = vi.fn();

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.values(actions).forEach((action) => action.mockReset().mockResolvedValue({ ok: true, data: undefined }));
  onApply.mockReset().mockResolvedValue({ applied: 1, failed: [] });
  onDecided.mockReset();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(<TripDraftsDialog drafts={[draft]} onApply={onApply} onClose={() => {}} onDecided={onDecided} tripId="t1" />));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

const press = (label: RegExp) => act(async () => { [...host.querySelectorAll("button")].find((button) => label.test(button.textContent ?? ""))!.click(); });

it("says who sent the draft and that the trip has moved on", () => {
  expect(host.textContent).toContain("Claude for Ana");
  expect(host.textContent).toContain("The trip has changed since this was drafted");
});

it("takes the draft before saving anything", async () => {
  await press(/^Apply/);
  expect(actions.claimTripDraft.mock.invocationCallOrder[0]).toBeLessThan(onApply.mock.invocationCallOrder[0]);
  expect(onDecided).toHaveBeenCalledWith("d1");
});

it("saves nothing when someone else already took it", async () => {
  actions.claimTripDraft.mockResolvedValue({ ok: false, error: "Someone already dealt with this draft." });
  await press(/^Apply/);
  expect(onApply).not.toHaveBeenCalled();
  expect(host.textContent).toContain("already dealt with");
});

it("puts the draft back when none of it saved", async () => {
  onApply.mockResolvedValue({ applied: 0, failed: ["agenda"] });
  await press(/^Apply/);
  expect(actions.reopenTripDraft).toHaveBeenCalledWith("t1", "d1");
  expect(onDecided).not.toHaveBeenCalled();
});

it("dismisses without applying", async () => {
  await press(/^Dismiss/);
  expect(actions.dismissTripDraft).toHaveBeenCalledWith("t1", "d1");
  expect(onApply).not.toHaveBeenCalled();
});
