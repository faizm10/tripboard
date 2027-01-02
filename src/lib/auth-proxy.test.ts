// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ getDatabase: () => ({}) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

import { getAuth } from "@/lib/auth";
import { proxyOptions } from "@/lib/auth-proxy";

const secret = "p".repeat(32);
afterEach(() => vi.unstubAllEnvs());

function deploy(env: Record<string, string>) {
  for (const [name, value] of Object.entries({ BETTER_AUTH_SECRET: "x".repeat(32), BETTER_AUTH_URL: "", VERCEL_URL: "", AUTH_PROXY_URL: "", AUTH_PROXY_SECRET: secret, ...env })) vi.stubEnv(name, value);
  return getAuth()!;
}
const passBack = (auth: ReturnType<typeof deploy>, origin: string) => auth.handler(new Request(`${origin}/api/auth/oauth-proxy-callback?callbackURL=%2Ftrips&profile=forged`));

describe("Google sign-in on previews", () => {
  it("is off without a shared secret", () => {
    expect(proxyOptions({ baseUrl: "https://live.example", proxy: undefined })).toBeNull();
  });

  it("never lets the live site accept a passed-back sign-in", async () => {
    expect((await passBack(deploy({ BETTER_AUTH_URL: "https://live.example" }), "https://live.example")).status).toBe(404);
  });

  it("lets a preview read one, and turns away anything not encrypted with the secret", async () => {
    const auth = deploy({ VERCEL_URL: "preview.example", AUTH_PROXY_URL: "https://live.example" });
    const response = await passBack(auth, "https://preview.example");
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toContain("invalid_profile");
    expect(response.headers.get("set-cookie") ?? "").not.toContain("session_token");
  });
});
