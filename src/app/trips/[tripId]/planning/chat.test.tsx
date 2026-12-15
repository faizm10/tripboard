import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PlanningChat } from "./chat";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
function open() {
  const dialog = document.querySelector("dialog")!;
  dialog.showModal = () => {
    dialog.open = true;
  };
  dialog.close = () => {
    dialog.open = false;
  };
  fireEvent.click(screen.getByText("Ask AI"));
}
it("offers connection on a local installation", () => {
  render(<PlanningChat trip="t" account={{ accounts: [] }} providers={[]} busy={false} save={vi.fn()} />);
  open();
  expect(screen.getByText("Continue with ChatGPT").closest("form")?.getAttribute("action")).toBe(
    "/api/planning/chatgpt",
  );
});
it("sends the connected plan choice and previews a draft before saving", async () => {
  const save = vi.fn(async () => true);
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      new Response("Consider London.", {
        headers: {
          "X-Planning-Sources": btoa(JSON.stringify([{ label: "Roadblind", url: "https://fernbus.vercel.app/" }])),
        },
      }),
    )
    .mockResolvedValueOnce(new Response('[[{"title":"London","kind":"Place","currency":"GBP"}]]'));
  vi.stubGlobal("fetch", fetcher);
  render(
    <PlanningChat
      trip="t"
      account={{ active: "test", accounts: [{ client: "test", email: "me@example.org", connected: true }] }}
      providers={[]}
      busy={false}
      save={save}
    />,
  );
  open();
  fireEvent.change(screen.getByLabelText("Message"), { target: { value: "Where?" } });
  fireEvent.click(screen.getByText("Send"));
  await screen.findByText("Consider London.");
  expect(screen.getByRole("link", { name: /Roadblind/ }).getAttribute("href")).toBe("https://fernbus.vercel.app/");
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({
    client: "test",
    provider: "subscription",
    draft: false,
    research: true,
  });
  fireEvent.click(screen.getByText("Draft paths"));
  const button = await screen.findByText("Save path");
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(button);
  expect(save).toHaveBeenCalledWith([[expect.objectContaining({ title: "London" })]]);
});
