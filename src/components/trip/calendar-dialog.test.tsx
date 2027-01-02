import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ getCalendarFeed: vi.fn(), createCalendarFeed: vi.fn(), removeCalendarFeed: vi.fn() }));
vi.mock("@/app/trips/group-actions", () => actions);

const { CalendarDialog } = await import("./calendar-dialog");
const show = (demo = false) => render(<CalendarDialog demo={demo} onClose={() => {}} tripId="t1" />);

beforeEach(() => {
  vi.clearAllMocks();
  actions.getCalendarFeed.mockResolvedValue({ ok: true, data: { path: null } });
  actions.createCalendarFeed.mockResolvedValue({ ok: true, data: { path: "/api/calendar/abc.ics" } });
  actions.removeCalendarFeed.mockResolvedValue({ ok: true, data: { path: null } });
});

describe("CalendarDialog", () => {
  it("makes a link only when asked, then offers each calendar app", async () => {
    show();
    const make = await screen.findByRole("button", { name: "Make my calendar link" });
    expect(actions.createCalendarFeed).not.toHaveBeenCalled();
    fireEvent.click(make);
    const apple = await screen.findByRole("link", { name: "Apple Calendar" });
    expect(apple.getAttribute("href")).toMatch(/^webcal:\/\/.*\/api\/calendar\/abc\.ics$/);
    fireEvent.click(screen.getByRole("button", { name: "One event for the trip" }));
    expect(screen.getByRole("link", { name: "Apple Calendar" }).getAttribute("href")).toContain("?view=trip");
    expect(screen.getByRole("link", { name: "Google Calendar" }).getAttribute("href")).toContain(encodeURIComponent("?view=trip"));
  });

  it("turns an existing link off", async () => {
    actions.getCalendarFeed.mockResolvedValue({ ok: true, data: { path: "/api/calendar/abc.ics" } });
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Turn off link" }));
    expect(await screen.findByText("Link turned off")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Apple Calendar" })).toBeNull();
  });

  it("offers only the download on the demo trip", () => {
    show(true);
    expect(actions.getCalendarFeed).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: /Download a one-time copy/ }).getAttribute("href")).toBe("/trips/t1/calendar");
  });
});
