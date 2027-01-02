import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getClaudeConnection = vi.hoisted(() => vi.fn());
vi.mock("@/app/account/connection-actions", () => ({ getClaudeConnection }));

const { ClaudeDialog } = await import("./claude-dialog");
const address = "https://trips.example/api/mcp";
const show = (demo = false) => render(<ClaudeDialog demo={demo} onClose={() => {}} tripTitle="Lisbon crew" />);
const found = (data: object) => getClaudeConnection.mockResolvedValue({ ok: true, data });

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("ClaudeDialog", () => {
  it("shows the address, steps and examples for this trip before Claude is connected", async () => {
    found({ address, status: "none" });
    show();
    expect(await screen.findByText(address)).toBeTruthy();
    expect(screen.getByText("Connect it once")).toBeTruthy();
    expect(screen.getAllByText(/“Lisbon crew”/)).toHaveLength(3);
    expect(screen.queryByRole("link", { name: "Open Claude" })).toBeNull();
  });

  it("swaps the steps for a link to Claude once the person comes back connected", async () => {
    found({ address, status: "none" });
    show();
    await screen.findByText("Connect it once");
    found({ address, status: "ready" });
    fireEvent.focus(window);
    expect(await screen.findByText("Claude is connected.")).toBeTruthy();
    expect(screen.queryByText("Connect it once")).toBeNull();
    expect(screen.getByRole("link", { name: "Open Claude" })).toBeTruthy();
  });

  it("says when Claude can only read", async () => {
    found({ address, status: "read-only" });
    show();
    expect(await screen.findByText(/it can only read trips/)).toBeTruthy();
  });

  it("offers no address when connecting is off", async () => {
    found({ address: null, status: "none" });
    show();
    expect(await screen.findByText(/switched off on this server/)).toBeTruthy();
    expect(screen.queryByText("Connect it once")).toBeNull();
  });

  it("explains itself on the demo trip without asking the server", () => {
    show(true);
    expect(screen.getByRole("link", { name: "make an account" })).toBeTruthy();
    expect(screen.getAllByText(/“Lisbon crew”/)).toHaveLength(3);
    expect(getClaudeConnection).not.toHaveBeenCalled();
  });
});
