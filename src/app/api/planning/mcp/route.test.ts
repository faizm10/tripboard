// @vitest-environment node
import { expect, it, vi } from "vitest";
import { POST } from "./route";
import { writeBoard } from "@/lib/planning/store";
vi.mock("@/lib/planning/connections", () => ({
  connectedTrip: async (header: string) => (header === "Bearer test" ? { tripId: "trip", userId: "me" } : null),
}));
vi.mock("@/lib/planning/store", () => ({
  memberTrip: async () => ({ id: "trip" }),
  readBoard: async () => ({ revision: 2, nodes: [], applied: [] }),
  writeBoard: vi.fn(async () => ({ revision: 3 })),
}));
async function call(method: string, params: object = {}, authorization = "Bearer test") {
  return POST(
    new Request("https://example.org/api/planning/mcp", {
      method: "POST",
      headers: {
        authorization,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
}
it("requires a trip connection and exposes only draft and research tools", async () => {
  expect((await call("tools/list", {}, "")).status).toBe(401);
  const data = await (await call("tools/list")).json();
  expect(data.result.tools.map((t: { name: string }) => t.name)).toEqual(["read_plan", "roadblind", "add_paths"]);
});
it("rejects stale writes and appends to the token's trip", async () => {
  const add = async (revision: number) =>
    (
      await (
        await call("tools/call", {
          name: "add_paths",
          arguments: { revision, parent: null, paths: [[{ title: "Rome", kind: "Place", currency: "EUR" }]] },
        })
      ).json()
    ).result;
  expect((await add(1)).isError).toBe(true);
  expect(writeBoard).not.toHaveBeenCalled();
  expect((await add(2)).isError).toBe(false);
  expect(writeBoard).toHaveBeenCalledWith("trip", 2, [expect.objectContaining({ title: "Rome", parent: null })]);
});
