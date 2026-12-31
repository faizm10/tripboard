import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PlaceHours } from "./day-context";

const request = vi.fn();
const selectStop = vi.fn();

function show(placeId = "p1") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <article aria-label="Joe's Pizza" onClick={selectStop} tabIndex={0}>
        <PlaceHours date="2027-01-04" placeId={placeId} placeName="Joe's Pizza" />
      </article>
    </QueryClientProvider>,
  );
}

const button = () => screen.getByRole("button", { name: "Hours for Joe's Pizza" });

beforeEach(() => {
  vi.stubGlobal("fetch", request);
  request.mockImplementation(async () => Response.json({ status: "open", text: "Open 9 AM – 5 PM" }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.resetAllMocks(); });

describe("PlaceHours", () => {
  it("asks for nothing until it's clicked", async () => {
    show();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(button().textContent).toBe("Hours");
    expect(request).not.toHaveBeenCalled();
  });

  it("shows the hours after a click, without selecting the stop", async () => {
    show();
    button().focus();
    // fireEvent returns false when preventDefault was called.
    expect(fireEvent.click(button())).toBe(false);
    expect(await screen.findByText("Checking…")).toBeTruthy();
    const hours = await screen.findByText("Open 9 AM – 5 PM");
    expect(hours.className).toBe("place-hours open");
    expect(document.activeElement).toBe(hours);
    expect(screen.queryByRole("button")).toBeNull();
    expect(selectStop).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledExactlyOnceWith("/api/places/p1/hours?date=2027-01-04");
  });

  it("goes quiet when the hours are unknown and hands focus to the stop", async () => {
    request.mockImplementation(async () => Response.json({ status: "unknown", text: "" }));
    show();
    button().focus();
    fireEvent.click(button());
    await waitFor(() => expect(screen.queryByRole("button")).toBeNull());
    const stop = screen.getByRole("article");
    expect(stop.textContent).toBe("");
    expect(document.activeElement).toBe(stop);
  });

  it("offers the button again after a failed request", async () => {
    request.mockImplementationOnce(async () => new Response("", { status: 500 }));
    show();
    fireEvent.click(button());
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    fireEvent.click(await screen.findByRole("button", { name: "Hours for Joe's Pizza" }));
    expect(await screen.findByText("Open 9 AM – 5 PM")).toBeTruthy();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("shows no button for demo places", () => {
    show("demo-joes-pizza");
    expect(screen.queryByRole("button")).toBeNull();
  });
});
