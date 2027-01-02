import { act, cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const stored = new Map<string, string>();
const storage = { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value) };

beforeEach(() => { stored.clear(); vi.resetModules(); vi.stubGlobal("localStorage", storage); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const load = async () => ({ ...(await import("./new-badge")), ...(await import("@/lib/new-features")) });

describe("NewBadge", () => {
  it("goes away everywhere once that feature is opened, and stays away", async () => {
    const { NewBadge, markFeatureSeen } = await load();
    render(<><NewBadge feature="claude" /><NewBadge feature="claude" /><NewBadge feature="calendar" /></>);
    expect(screen.getAllByText("New")).toHaveLength(3);
    act(() => markFeatureSeen("claude"));
    expect(screen.getAllByText("New")).toHaveLength(1);
    cleanup();
    vi.resetModules();
    const next = await load();
    render(<next.NewBadge feature="claude" />);
    expect(screen.queryByText("New")).toBeNull();
  });

  it("still goes away when the browser blocks storage", async () => {
    const blocked = () => { throw new Error("blocked"); };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
    const { NewBadge, markFeatureSeen } = await load();
    render(<NewBadge feature="calendar" />);
    act(() => markFeatureSeen("calendar"));
    expect(screen.queryByText("New")).toBeNull();
  });

  it("isn't in the server's page, so nobody sees it flash", async () => {
    const { NewBadge } = await load();
    expect(renderToString(<NewBadge feature="claude" />)).toBe("");
  });
});
