// @vitest-environment node
import { drizzle } from "drizzle-orm/pg-proxy";
import { describe, expect, it } from "vitest";
import { memberEmails } from "./store";

describe("memberEmails", () => {
  it("compares account ids as text, and looks people up by lower-case address", async () => {
    let query = "";
    const db = drizzle(async (sql) => { query = sql; return { rows: [["u1", "Ana", "Ana@Example.com"]] }; });
    const members = await memberEmails(db as unknown as Parameters<typeof memberEmails>[0], "t1");
    expect(query).toContain('"better_auth"."user"."id"::text = "trip_members"."user_id"');
    expect(members.get("ana@example.com")).toMatchObject({ userId: "u1", name: "Ana" });
  });
});
