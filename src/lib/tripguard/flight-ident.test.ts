import { describe, expect, it } from "vitest";
import { flightIdent } from "./flight-ident";

describe("flightIdent", () => {
  it.each([
    ["Korean Air", "KE 74", "KE74"],
    ["", "ac0856", "AC856"],
    ["AC", "856", "AC856"],
    ["", "U2 1234", "U21234"],
    ["WS", "0007", "WS7"],
  ])("reads %s %s as %s", (airline, number, ident) => {
    expect(flightIdent(airline, number)).toBe(ident);
  });

  it("gives up without an airline code", () => {
    expect(flightIdent("Air Canada", "856")).toBeNull();
    expect(flightIdent("", "")).toBeNull();
  });
});
