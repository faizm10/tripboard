import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppConnection } from "@/lib/connect/connections";

const refresh = vi.fn();
const router = { refresh };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/app/account/connection-actions", () => ({ disconnectConnectedApp: vi.fn() }));

const { AccountConnections } = await import("./account-connections");

const address = "https://trips.example/api/mcp";
const claude: AppConnection = { clientId: "c1", app: "claude", name: "Claude", from: "claude.ai", canDraft: true, connectedAt: "2026-12-31T00:00:00.000Z" };

beforeEach(() => refresh.mockClear());
afterEach(cleanup);

describe("AccountConnections", () => {
  it("shows the steps for Claude and marks ChatGPT as coming soon", () => {
    render(<AccountConnections address={address} connections={[]} demo={false} />);
    expect(screen.getByText("Connect Claude")).toBeTruthy();
    expect(screen.getByText("Coming soon").parentElement?.textContent).toContain("ChatGPT");
    expect(screen.queryByText("Connect ChatGPT")).toBeNull();
    expect(screen.queryByText("Connected")).toBeNull();
  });

  it("marks Claude connected and keeps only what is left", () => {
    render(<AccountConnections address={address} connections={[claude]} demo={false} />);
    expect(screen.getByText("Connected")).toBeTruthy();
    expect(screen.getByText("Connect another app")).toBeTruthy();
    expect(screen.queryByText("Connect Claude")).toBeNull();
    expect(screen.getByText("Coming soon")).toBeTruthy();
  });

  it("keeps Claude's steps when an unknown app only calls itself Claude", () => {
    render(<AccountConnections address={address} connections={[{ ...claude, app: null, from: "elsewhere.example" }]} demo={false} />);
    expect(screen.getByText("Connect Claude")).toBeTruthy();
  });

  it("still offers the address once every known app is connected", () => {
    render(<AccountConnections address={address} connections={[claude, { ...claude, clientId: "c2", app: "chatgpt", name: "ChatGPT" }]} demo={false} />);
    expect(screen.getByText(address)).toBeTruthy();
    expect(screen.queryByText("Coming soon")).toBeNull();
  });

  it("looks again when the person comes back, once per return", () => {
    render(<AccountConnections address={address} connections={[]} demo={false} />);
    fireEvent.focus(window);
    fireEvent(document, new Event("visibilitychange"));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("keeps Disconnect but offers nothing new when connecting is off", () => {
    render(<AccountConnections address={null} connections={[claude]} demo={false} />);
    expect(screen.getByRole("button", { name: "Disconnect" })).toBeTruthy();
    expect(screen.queryByText("Connect another app")).toBeNull();
    fireEvent.focus(window);
    expect(refresh).not.toHaveBeenCalled();
  });
});
