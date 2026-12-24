import { describe, expect, it, vi } from "vitest";
import { bumpTripRevision, memberTripRevision } from "@/lib/trip-revision";

describe("bumpTripRevision", () => {
  it("never throws when the database rejects the update", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const db = { update: () => ({ set: () => ({ where: () => Promise.reject(new Error('column "revision" does not exist')) }) }) };
    await expect(bumpTripRevision(db as never, "trip")).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("memberTripRevision", () => {
  function fakeDb(result: Promise<unknown[]>) {
    const chain = { from: () => chain, innerJoin: () => chain, where: () => chain, limit: () => result };
    return { select: () => chain } as never;
  }

  it("returns the revision for a member", async () => {
    expect(await memberTripRevision(fakeDb(Promise.resolve([{ revision: 7 }])), "trip", "user")).toBe(7);
  });

  it("returns null for someone who isn't a member", async () => {
    expect(await memberTripRevision(fakeDb(Promise.resolve([])), "trip", "user")).toBeNull();
  });

  it("returns null before the migration runs", async () => {
    expect(await memberTripRevision(fakeDb(Promise.reject(new Error("missing column"))), "trip", "user")).toBeNull();
  });
});
