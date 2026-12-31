import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AddPlaceDialog } from "./add-place-dialog";

afterEach(() => vi.unstubAllGlobals());

describe("AddPlaceDialog search", () => {
  it("searches once after typing stops, not for every letter", async () => {
    const place = { fsqPlaceId: "p1", name: "Joe's Pizza", address: "7 Carmine St", neighborhood: "West Village", coordinates: [-74, 40.7], category: "Eat" };
    const request = vi.fn(async () => Response.json({ results: [place], demo: false }));
    vi.stubGlobal("fetch", request);
    render(<QueryClientProvider client={new QueryClient()}><AddPlaceDialog destination="New York" onAdd={() => {}} onClose={() => {}} /></QueryClientProvider>);
    const input = screen.getByLabelText("Search places");
    for (const value of ["jo", "joe", "joes", "joes "]) fireEvent.change(input, { target: { value } });
    expect(request).not.toHaveBeenCalled();
    expect(await screen.findByText("Joe's Pizza")).toBeTruthy();
    expect(request).toHaveBeenCalledExactlyOnceWith("/api/places/autocomplete?q=joes&near=New%20York");
  });
});
