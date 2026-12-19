"use client";

import { FlightArcMap } from "@/components/trip/flight-arc-map";

/**
 * Marketing beat for getting there: a soft MapLibre globe with an animated
 * great-circle, using the same flightcn components as the trip board.
 */
export function LandingFlights() {
  return (
    <section className="lp-flights" aria-labelledby="lp-flights-title">
      <div className="lp-flights-copy">
        <p className="eyebrow">Getting there</p>
        <h2 id="lp-flights-title">
          The flight looks as good <span>as the day plan.</span>
        </h2>
        <p>
          Paste a booking or add airport codes, and Tripboard draws the arc so the group can see the journey before the walk.
        </p>
      </div>
      <div className="lp-flights-map">
        <FlightArcMap
          arcs={[{ from: "YYZ", to: "JFK" }]}
          animate
          showLabel
          className="lp-flights-arc"
        />
        <p className="lp-flights-caption">Toronto → New York · sample route</p>
      </div>
    </section>
  );
}
