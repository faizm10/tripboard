import { afterEach, describe, expect, it, vi } from "vitest";
import { databaseUrl, envValue, authSettings } from "@/lib/env";

afterEach(() => vi.unstubAllEnvs());

describe("environment values", () => {
  it("treats the vercel placeholder as missing", () => {
    vi.stubEnv("DATABASE_URL", "[SENSITIVE]");
    expect(envValue("DATABASE_URL")).toBeUndefined();
    expect(databaseUrl()).toBeUndefined();
  });

  it("only accepts postgres URLs for the database", () => {
    vi.stubEnv("DATABASE_URL", "not-a-url");
    expect(databaseUrl()).toBeUndefined();
    vi.stubEnv("DATABASE_URL", "postgresql://user:pass@host/db");
    expect(databaseUrl()).toBe("postgresql://user:pass@host/db");
  });

  it("turns sign-in off when the auth secret is too short", () => {
    vi.stubEnv("BETTER_AUTH_URL", "https://tripboard.example.com/");
    vi.stubEnv("BETTER_AUTH_SECRET", "short");
    expect(authSettings()).toBeNull();
    vi.stubEnv("BETTER_AUTH_SECRET", "x".repeat(32));
    expect(authSettings()).toEqual({ secret: "x".repeat(32), baseUrl: "https://tripboard.example.com", google: null });
  });

  it("offers Google only when both its client id and secret are set", () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "x".repeat(32));
    vi.stubEnv("GOOGLE_CLIENT_ID", "id");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "");
    expect(authSettings()?.google).toBeNull();
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "secret");
    expect(authSettings()?.google).toEqual({ clientId: "id", clientSecret: "secret" });
  });

  it("falls back to the deployment's own URL on previews", () => {
    vi.stubEnv("BETTER_AUTH_URL", "");
    vi.stubEnv("VERCEL_URL", "tripboard-git-x.vercel.app");
    vi.stubEnv("BETTER_AUTH_SECRET", "x".repeat(32));
    expect(authSettings()?.baseUrl).toBe("https://tripboard-git-x.vercel.app");
  });
});
