import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const saveNotificationSettings = vi.fn(async (settings: unknown) => ({ ok: true as const, data: settings }));
vi.mock("@/app/account/notification-actions", () => ({ saveNotificationSettings: (settings: unknown) => saveNotificationSettings(settings) }));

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
