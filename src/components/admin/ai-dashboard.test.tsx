import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AiDashboard, formatCost } from "./ai-dashboard";

vi.mock("next/link", () => ({ default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a> }));

const features = [{ feature: "tripguard_conditions", label: "Weather and travel advice checks", enabled: true }, { feature: "tripguard_briefs", label: "Morning briefs", enabled: false }];

describe("AiDashboard", () => {
  it("shows runs by task and model with totals and switches", () => {
    render(<AiDashboard days={7} features={features} ranges={[1, 7, 30]} stats={{ days: 7, rows: [{ task: "plan", model: "anthropic/claude-haiku-5.5", runs: 12, failed: 1, inputTokens: 40000, outputTokens: 9000, avgSeconds: 4.25, cost: 0.085 }], totals: { runs: 12, failed: 1, inputTokens: 40000, outputTokens: 9000, cost: 0.085, unpriced: 0 } }} />);
    expect(screen.getByText("anthropic/claude-haiku-5.5")).toBeTruthy();
    expect(screen.getByText("1 failed")).toBeTruthy();
    expect(screen.getAllByText("$0.09").length).toBe(2);
    expect(screen.getByText("4.3 s")).toBeTruthy();
    expect(screen.getByText("Off")).toBeTruthy();
    expect(screen.getByRole("link", { name: "7 d" }).getAttribute("aria-current")).toBe("page");
  });

  it("explains when there's no history", () => {
    render(<AiDashboard days={30} features={features} ranges={[30]} stats={null} />);
    expect(screen.getByText(/Run history isn't available/)).toBeTruthy();
  });

  it("formats tiny and unknown costs", () => {
    expect(formatCost(0.004)).toBe("< $0.01");
    expect(formatCost(0)).toBe("$0.00");
    expect(formatCost(null)).toBe("—");
  });
});
