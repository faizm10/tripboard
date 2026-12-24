import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const saveNotificationSettings = vi.fn(async (settings: unknown) => ({ ok: true as const, data: settings }));
const linkImessage = vi.fn(async (phone: string) => ({ ok: true as const, data: { handle: phone, assignedNumber: "+14155550123", status: "pending" as const } }));
const unlinkImessage = vi.fn(async () => ({ ok: true as const, data: { unlinked: true } }));
vi.mock("@/app/account/notification-actions", () => ({
  saveNotificationSettings: (settings: unknown) => saveNotificationSettings(settings),
  linkImessage: (phone: string) => linkImessage(phone),
  unlinkImessage: () => unlinkImessage(),
}));

const { AccountNotifications, urlBase64ToUint8Array } = await import("./account-notifications");

describe("AccountNotifications", () => {
  it("decodes VAPID keys", () => {
    expect(Array.from(urlBase64ToUint8Array("AQID_-8"))).toEqual([1, 2, 3, 255, 239]);
  });

  it("saves channel and level changes", async () => {
    render(<AccountNotifications demo={false} initial={{ email: true, push: true, minSeverity: "warning", dailyBrief: true }} publicKey={null} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Email me" }));
    await waitFor(() => expect(saveNotificationSettings).toHaveBeenLastCalledWith({ email: false, push: true, minSeverity: "warning", dailyBrief: true }));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "critical" } });
    await waitFor(() => expect(saveNotificationSettings).toHaveBeenLastCalledWith({ email: false, push: true, minSeverity: "critical", dailyBrief: true }));
  });
});

describe("iMessage linking", () => {
  it("asks for a number, then explains the one text needed to finish", async () => {
    render(<AccountNotifications demo={false} imessage={{ available: true, handle: null, assignedNumber: null, status: "none" }} initial={{ email: true, push: true, minSeverity: "warning", dailyBrief: true }} publicKey={null} />);
    fireEvent.change(screen.getByLabelText("Get alerts by iMessage"), { target: { value: "+14165550100" } });
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(await screen.findByText("+14155550123")).toBeTruthy();
    expect(linkImessage).toHaveBeenCalledWith("+14165550100");
  });

  it("is hidden where iMessage isn't offered", () => {
    render(<AccountNotifications demo={false} imessage={{ available: false, handle: null, assignedNumber: null, status: "none" }} initial={{ email: true, push: true, minSeverity: "warning", dailyBrief: true }} publicKey={null} />);
    expect(screen.queryByText("iMessage")).toBeNull();
  });
});
