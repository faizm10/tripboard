import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Planning } from "./planning";
import { empty } from "@/lib/planning/plan";
vi.mock("./actions", () => ({}));
vi.mock("./lookup", () => ({}));
vi.mock("./connect", () => ({}));
afterEach(cleanup);
it("branches from the same stop and compares both journeys", async () => {
  render(
    <Planning
      initial={empty}
      trip={{ id: "demo", title: "Europe", destination: "Toronto", start: "", end: "" }}
      providers={[]}
      demo
      web={false}
    />,
  );
  for (const [button, title] of [
    ["New path", "London"],
    ["Add next stop", "Paris"],
    ["Add alternative", "Berlin"],
  ]) {
    fireEvent.click(screen.getByRole("button", { name: button }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: title } });
    fireEvent.click(screen.getByText("Save option"));
    await screen.findByRole("heading", { name: title });
  }
  fireEvent.click(screen.getByText("Compare paths (2)"));
  expect(screen.getAllByText("London")).toHaveLength(2);
  expect(screen.getAllByText("Review path")).toHaveLength(2);
});
