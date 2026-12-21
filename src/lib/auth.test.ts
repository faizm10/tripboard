import { afterEach, describe, expect, it, vi } from "vitest";
import { authFailureMessage, isReadonlyCookieStoreError } from "@/lib/auth-errors";
import { isSignInUnavailable, resetSignInProbe } from "@/lib/auth-status";

const execute = vi.fn();
vi.mock("@/lib/db", () => ({ getDatabase: () => (process.env.DATABASE_URL ? { execute } : null) }));

afterEach(() => {
  vi.unstubAllEnvs();
  execute.mockReset();
  resetSignInProbe();
});

describe("session reads in Server Components", () => {
  it("recognizes Next.js blocking cookie writes during render", () => {
    expect(
      isReadonlyCookieStoreError(
        new Error("Cookies can only be modified in a Server Action or Route Handler."),
      ),
    ).toBe(true);
  });

  it("lets real auth failures surface", () => {
    expect(isReadonlyCookieStoreError(new Error("Auth server unreachable"))).toBe(false);
  });
});

describe("sign-in failure messages", () => {
  it("hides the provider's quota text behind a plain unavailable note", () => {
    const quota = { status: 402, code: "GENERIC_QUOTA_EXCEEDED", message: "Your account or project has exceeded the quota. Upgrade your plan to increase limits." };
    expect(authFailureMessage(quota, "Google sign-in could not start.")).toBe("Sign-in is unavailable right now. Try again in a moment.");
    expect(authFailureMessage({ status: 503 }, "fallback")).toBe("Sign-in is unavailable right now. Try again in a moment.");
  });

  it("keeps the auth server's own message for ordinary failures", () => {
    expect(authFailureMessage({ status: 401, message: "Invalid email or password" }, "fallback")).toBe("Invalid email or password");
    expect(authFailureMessage({ status: 503, error: "Sign-in is unavailable right now." }, "fallback")).toBe("Sign-in is unavailable right now. Try again in a moment.");
    expect(authFailureMessage({ status: 400 }, "Google sign-in could not start.")).toBe("Google sign-in could not start.");
  });
});

describe("sign-in outage probe", () => {
  it("flags a refusing database once and serves the answer from cache", async () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "x".repeat(32));
    vi.stubEnv("DATABASE_URL", "postgresql://user:pass@host/db");
    execute.mockRejectedValue(new Error("Your account or project has exceeded the quota."));
    expect(await isSignInUnavailable()).toBe(true);
    expect(await isSignInUnavailable()).toBe(true);
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("keeps the form when the database answers", async () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "x".repeat(32));
    vi.stubEnv("DATABASE_URL", "postgresql://user:pass@host/db");
    execute.mockResolvedValue([{ "?column?": 1 }]);
    expect(await isSignInUnavailable()).toBe(false);
  });

  it("never probes when sign-in isn't set up", async () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "");
    vi.stubEnv("DATABASE_URL", "postgresql://user:pass@host/db");
    expect(await isSignInUnavailable()).toBe(false);
    expect(execute).not.toHaveBeenCalled();
  });
});
