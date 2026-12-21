import { describe, expect, it, vi } from "vitest";
import { overallStatus, publicHealth, runHealthChecks, type HealthReport } from "@/lib/health";

describe("overallStatus", () => {
  it("is operational when nothing is failing, even with features switched off", () => {
    expect(overallStatus([{ status: "operational", critical: true }, { status: "not_configured", critical: false }])).toBe("operational");
  });

  it("is degraded when a non-critical check fails or anything is slow", () => {
    expect(overallStatus([{ status: "operational", critical: true }, { status: "down", critical: false }])).toBe("degraded");
    expect(overallStatus([{ status: "degraded", critical: true }])).toBe("degraded");
  });

  it("is down when a critical check is down", () => {
    expect(overallStatus([{ status: "down", critical: true }, { status: "operational", critical: false }])).toBe("down");
  });
});

describe("publicHealth", () => {
  it("drops admin-only detail text", () => {
    const report: HealthReport = {
      status: "degraded", version: "1.0.0", checkedAt: "2026-11-04T00:00:00.000Z",
      checks: [{ id: "schema", label: "Database schema", status: "degraded", probed: true, critical: false, detail: "Missing: trips.secret" }],
    };
    expect(JSON.stringify(publicHealth(report))).not.toContain("trips.secret");
  });
});

describe("runHealthChecks", () => {
  it("answers from the app alone for the app scope", async () => {
    const report = await runHealthChecks({ scope: "app" });
    expect(report.status).toBe("operational");
    expect(report.checks.map((check) => check.id)).toEqual(["app"]);
  });
});

describe("auth probe", () => {
  it("reports sign-in as down when it is set up but there is no database", async () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "x".repeat(32));
    vi.stubEnv("DATABASE_URL", "");
    try {
      const report = await runHealthChecks();
      expect(report.checks.find((check) => check.id === "auth")?.status).toBe("down");
      expect(report.status).toBe("down");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("reports sign-in as not set up without a secret", async () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "");
    vi.stubEnv("DATABASE_URL", "");
    try {
      const report = await runHealthChecks();
      expect(report.checks.find((check) => check.id === "auth")?.status).toBe("not_configured");
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
