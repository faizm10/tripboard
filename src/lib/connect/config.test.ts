// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { appLabel, connectBaseUrl, isConnectAuthPath, knownApp, redirectTarget } from "./config";
import { resumeAuthorizeQuery } from "./resume";

afterEach(() => vi.unstubAllEnvs());

describe("connectBaseUrl", () => {
  function configure() {
    vi.stubEnv("DATABASE_URL", "postgres://user:pass@localhost:5432/db");
    vi.stubEnv("BETTER_AUTH_SECRET", "x".repeat(32));
    vi.stubEnv("BETTER_AUTH_URL", "https://trips.example/");
    vi.stubEnv("TRIPBOARD_DISABLE", "");
  }

  it("is the public origin once sign-in is set up", () => {
    configure();
    expect(connectBaseUrl()).toBe("https://trips.example");
  });

  it("is null when switched off, in demo mode, or without a public address", () => {
    configure();
    vi.stubEnv("TRIPBOARD_DISABLE", "connected_apps");
    expect(connectBaseUrl()).toBeNull();
    configure();
    vi.stubEnv("DATABASE_URL", "");
    expect(connectBaseUrl()).toBeNull();
    configure();
    vi.stubEnv("BETTER_AUTH_URL", "");
    vi.stubEnv("VERCEL_URL", "");
    expect(connectBaseUrl()).toBeNull();
  });
});

it("closes only the connected-app routes, never normal sign-in", () => {
  expect(["/api/auth/oauth2/register", "/api/auth/oauth2/token", "/api/auth/jwks", "/api/auth/.well-known/oauth-authorization-server"].every(isConnectAuthPath)).toBe(true);
  expect(["/api/auth/sign-in/email", "/api/auth/callback/google", "/api/auth/get-session"].some(isConnectAuthPath)).toBe(false);
});

describe("redirectTarget", () => {
  it("recognises Claude, ChatGPT and apps on this computer", () => {
    expect(redirectTarget("https://claude.ai/api/mcp/auth_callback")).toEqual({ label: "claude.ai", known: true });
    expect(redirectTarget("https://chatgpt.com/connector_platform_oauth_redirect")?.known).toBe(true);
    expect(redirectTarget("http://localhost:52133/callback")?.known).toBe(true);
  });

  it("warns about look-alikes and other schemes", () => {
    expect(redirectTarget("https://claude.ai.evil.example/cb")).toEqual({ label: "claude.ai.evil.example", known: false });
    expect(redirectTarget("http://claude.ai/cb")?.known).toBe(false);
    expect(redirectTarget("nonsense")).toBeNull();
  });
});

describe("knownApp", () => {
  it("goes by the addresses an app returns to", () => {
    expect(knownApp(["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"])).toBe("claude");
    expect(knownApp(["https://chatgpt.com/connector_platform_oauth_redirect"])).toBe("chatgpt");
  });

  it("needs every address to belong to the same app", () => {
    expect(knownApp(["https://claude.ai/cb", "https://evil.example/cb"])).toBeNull();
    expect(knownApp(["https://claude.ai/cb", "https://chatgpt.com/cb"])).toBeNull();
    expect(knownApp(["http://claude.ai/cb"])).toBeNull();
    expect(knownApp(["http://localhost:5000/cb"])).toBeNull();
    expect(knownApp([])).toBeNull();
  });
});

it("trims the name an app gives itself", () => {
  expect(appLabel("  Cla\u202eude\n ")).toBe("Claude");
  expect(appLabel("a".repeat(200))).toHaveLength(60);
  expect(appLabel("")).toBe("An unnamed app");
});

it("restarts the app's request after sign-in without its signature or prompt", () => {
  const query = new URLSearchParams(resumeAuthorizeQuery({ client_id: "abc", state: "s", code_challenge: "c", prompt: "login", sig: "x", exp: "1", ba_iat: "2" })!);
  expect(Object.fromEntries(query)).toEqual({ client_id: "abc", state: "s", code_challenge: "c" });
  expect(resumeAuthorizeQuery({ state: "s" })).toBeNull();
});
