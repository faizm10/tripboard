// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { connectedAccess, withinLimit, getViewerTrip } = vi.hoisted(() => ({ connectedAccess: vi.fn(), withinLimit: vi.fn(), getViewerTrip: vi.fn() }));
vi.mock("@/lib/db", () => ({ getDatabase: () => ({}) }));
vi.mock("@/lib/connect/access", async (original) => ({ ...(await original<typeof import("@/lib/connect/access")>()), connectedAccess }));
vi.mock("@/lib/connect/limits", async (original) => ({ ...(await original<typeof import("@/lib/connect/limits")>()), withinLimit }));
vi.mock("@/lib/trips", () => ({ getViewerTrip, listViewerTrips: async () => [] }));

import { POST } from "./route";

const BASE = "https://trips.example";
const TRIP = "c423fb61-39ad-427f-b46c-82b84cdb9569";

function call(method: string, params: object = {}, headers: Record<string, string> = {}) {
  return POST(new Request(`${BASE}/api/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  }));
}

beforeEach(() => {
  vi.stubEnv("DATABASE_URL", "postgres://user:pass@localhost:5432/db");
  vi.stubEnv("BETTER_AUTH_SECRET", "x".repeat(32));
  vi.stubEnv("BETTER_AUTH_URL", BASE);
  vi.stubEnv("TRIPBOARD_DISABLE", "");
  withinLimit.mockResolvedValue(true);
  connectedAccess.mockResolvedValue({ viewer: { id: "u1", name: "Ana" }, clientId: "app", appName: "Claude", scopes: new Set(["trips:read", "trips:draft"]) });
});
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe("POST /api/mcp", () => {
  it("is gone when the kill switch is on", async () => {
    vi.stubEnv("TRIPBOARD_DISABLE", "connected_apps");
    expect((await call("tools/list")).status).toBe(404);
    expect(connectedAccess).not.toHaveBeenCalled();
  });

  it("asks for sign-in, refuses other sites and slows down heavy use", async () => {
    expect((await call("tools/list", {}, { Origin: "https://evil.example" })).status).toBe(403);
    withinLimit.mockResolvedValueOnce(false);
    expect((await call("tools/list")).status).toBe(429);
    connectedAccess.mockResolvedValue(null);
    expect((await call("tools/list")).status).toBe(401);
  });

  it("offers three read tools and one drafting tool, and no more", async () => {
    const { result } = await (await call("tools/list")).json();
    const tools = result.tools as { name: string; annotations: { readOnlyHint: boolean; destructiveHint?: boolean } }[];
    expect(tools.filter((tool) => tool.annotations.readOnlyHint).map((tool) => tool.name)).toEqual(["list_trips", "get_trip", "search_places"]);
    expect(tools.filter((tool) => !tool.annotations.readOnlyHint)).toMatchObject([{ name: "propose_changes", annotations: { destructiveHint: false } }]);
  });

  it("leaves drafting out when the person only allowed reading", async () => {
    connectedAccess.mockResolvedValue({ viewer: { id: "u1" }, clientId: "app", appName: "Claude", scopes: new Set(["trips:read"]) });
    const { result } = await (await call("tools/list")).json();
    expect(result.tools).toHaveLength(3);
  });

  it("refuses a trip the person isn't on, for every tool that takes one", async () => {
    getViewerTrip.mockResolvedValue(null);
    for (const [name, extra] of [["get_trip", {}], ["search_places", { query: "cafe" }], ["propose_changes", { summary: "x", agenda: "x" }]] as const) {
      const { result } = await (await call("tools/call", { name, arguments: { trip_id: TRIP, ...extra } })).json();
      expect(result.isError, name).toBe(true);
    }
  });

  it("doesn't pass on what went wrong inside", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    getViewerTrip.mockRejectedValue(new Error('relation "secret_table" does not exist'));
    const body = await (await call("tools/call", { name: "get_trip", arguments: { trip_id: TRIP } })).text();
    expect(body).not.toContain("secret_table");
  });
});
