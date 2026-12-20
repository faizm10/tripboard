"use client";

import { Bus, ExternalLink, Plane, Search, TrainFront, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { FlightArcMap } from "@/components/trip/flight-arc-map";
import { coachCityPair, type TransitCity } from "@/components/trip/day-transit-planner";
import { coachQuery, defaultTransitSource, type TransitSource } from "@/lib/coach-network";
import type { TransitOption, TransitOptionsResult, TransitStepSummary } from "@/lib/transit-routes";
import type { Flight, JourneyMode } from "@/lib/types";

export type FlightDraft = Omit<Flight, "id">;

const FERNBUS_URL = "https://fernbus.vercel.app/";

const journeyCopy = {
  flight: {
    label: "Flight",
    add: "Add a flight",
    edit: "Edit flight",
    operator: "Airline",
    number: "Flight no.",
    operatorPlaceholder: "Air Canada",
    numberPlaceholder: "AC 836",
    fromPlaceholder: "YYZ",
    toPlaceholder: "LIS",
    remove: "Remove flight",
    save: "Save flight",
    create: "Add flight",
  },
  train: {
    label: "Train",
    add: "Add a train",
    edit: "Edit train",
    operator: "Operator",
    number: "Train no.",
    operatorPlaceholder: "Amtrak",
    numberPlaceholder: "Acela 2153",
    fromPlaceholder: "Union Station",
    toPlaceholder: "Penn Station",
    remove: "Remove train",
    save: "Save train",
    create: "Add train",
  },
  bus: {
    label: "Bus",
    add: "Add a bus",
    edit: "Edit bus",
    operator: "Operator",
    number: "Bus no.",
    operatorPlaceholder: "FlixBus",
    numberPlaceholder: "FB 123",
    fromPlaceholder: "Port Authority",
    toPlaceholder: "South Station",
    remove: "Remove bus",
    save: "Save bus",
    create: "Add bus",
  },
} as const;

export function journeyModeOf(flight: Flight): JourneyMode {
  return flight.mode === "train" || flight.mode === "bus" ? flight.mode : "flight";
}

export function JourneyIcon({ mode, size = 16 }: { mode: JourneyMode; size?: number }) {
  if (mode === "train") return <TrainFront size={size} />;
  if (mode === "bus") return <Bus size={size} />;
  return <Plane size={size} />;
}

function rideSteps(option: TransitOption) {
  return option.steps.filter((step): step is Extract<TransitStepSummary, { kind: "ride" }> => step.kind === "ride");
}

/** FlixBus, FlixTrain, or Greyhound, plus the route number that fits the saved journey. */
function coachFill(region: "eu" | "us", option: TransitOption) {
  const rides = rideSteps(option);
  const train = rides.length > 0 && rides.every((step) => step.vehicle === "Train");
  return {
    mode: train ? "train" as const : "bus" as const,
    airline: region === "us" ? "Greyhound" : train ? "FlixTrain" : "FlixBus",
    number: rides.map((step) => step.line).filter(Boolean).join(" ").slice(0, 20),
  };
}

export function FlightPlanDialog({
  cities = [],
  flight,
  initialDate,
  mode = "flight",
  onClose,
  onDelete,
  onSave,
}: {
  cities?: TransitCity[];
  flight?: Flight | null;
  initialDate: string;
  mode?: JourneyMode;
  onClose: () => void;
  onDelete?: (flightId: string) => void;
  onSave: (flight: FlightDraft) => void;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  const [error, setError] = useState("");
  const [journeyMode, setJourneyMode] = useState<JourneyMode>(flight ? journeyModeOf(flight) : mode);
  const copy = journeyCopy[journeyMode];
  const [plannedDate, setPlannedDate] = useState(flight?.plannedDate ?? initialDate);
  const [arrivalDate, setArrivalDate] = useState(flight?.arrivalDate ?? initialDate);
  const [airline, setAirline] = useState(flight?.airline ?? "");
  const [flightNumber, setFlightNumber] = useState(flight?.flightNumber ?? "");
  const [fromCode, setFromCode] = useState(flight?.departureAirport ?? "");
  const [toCode, setToCode] = useState(flight?.arrivalAirport ?? "");
  const [departureTime, setDepartureTime] = useState(flight?.departureTime ?? "");
  const [arrivalTime, setArrivalTime] = useState(flight?.arrivalTime ?? "");
  const coachable = journeyMode !== "flight" && cities.length >= 2;
  const pair = coachCityPair(cities, plannedDate || initialDate);
  const initialSource = defaultTransitSource(cities.map((city) => city.country));
  const [source, setSource] = useState<Exclude<TransitSource, "local">>(initialSource === "us" ? "us" : "eu");
  const [fromCityId, setFromCityId] = useState(pair.fromId);
  const [toCityId, setToCityId] = useState(pair.toId);
  const resolvedFromId = cities.some((city) => city.id === fromCityId) ? fromCityId : pair.fromId;
  const resolvedToId = cities.some((city) => city.id === toCityId) && toCityId !== resolvedFromId ? toCityId : pair.toId;
  const fromCity = cities.find((city) => city.id === resolvedFromId);
  const toCity = cities.find((city) => city.id === resolvedToId);
  const lookupKey = `${source}|${resolvedFromId}|${resolvedToId}|${plannedDate}`;
  const [lookup, setLookup] = useState<
    | { key: string; status: "loading" }
    | { key: string; status: "error"; message: string; nextDate?: string }
    | ({ key: string; status: "done" } & TransitOptionsResult)
    | null
  >(null);
  const shownLookup = lookup?.key === lookupKey ? lookup : null;
  const previewArcs = useMemo(
    () => (journeyMode === "flight" ? [{ from: fromCode, to: toCode }] : []),
    [journeyMode, fromCode, toCode],
  );

  useEffect(() => {
    dialogRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  async function findCoaches(date = plannedDate) {
    if (!fromCity || !toCity || fromCity.id === toCity.id) return;
    const key = `${source}|${fromCity.id}|${toCity.id}|${date}`;
    setLookup({ key, status: "loading" });
    try {
      const response = await fetch("/api/routes/transit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: "fernbus",
          region: source,
          from: coachQuery(fromCity.name, fromCity.country),
          to: coachQuery(toCity.name, toCity.country),
          date,
          departureTime: "",
        }),
      });
      const body = await response.json().catch(() => null) as (TransitOptionsResult & { error?: string; nextDate?: string }) | null;
      if (!response.ok) {
        setLookup({ key, status: "error", message: body?.error ?? "", nextDate: body?.nextDate });
        return;
      }
      setLookup({ key, status: "done", ...(body as TransitOptionsResult) });
    } catch {
      setLookup({ key, status: "error", message: "" });
    }
  }

  function chooseOption(option: TransitOption) {
    const filled = coachFill(source, option);
    setJourneyMode(filled.mode);
    setAirline(filled.airline);
    setFlightNumber(filled.number);
    if (fromCity) setFromCode(fromCity.name);
    if (toCity) setToCode(toCity.name);
    if (option.departDate) setPlannedDate(option.departDate);
    if (option.arriveDate) setArrivalDate(option.arriveDate);
    if (option.departs) setDepartureTime(option.departs);
    if (option.arrives) setArrivalTime(option.arrives);
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const departureAirport = String(form.get("departureAirport") ?? "").trim();
    const arrivalAirport = String(form.get("arrivalAirport") ?? "").trim();
    if (journeyMode === "flight") {
      if (!/^[A-Za-z]{3}$/.test(departureAirport) || !/^[A-Za-z]{3}$/.test(arrivalAirport)) {
        setError("Use three-letter airport codes, such as YYZ or LIS.");
        return;
      }
    } else if (departureAirport.length < 2 || arrivalAirport.length < 2) {
      setError(journeyMode === "train" ? "Name both stations." : "Name both stops.");
      return;
    }
    onSave({
      mode: journeyMode,
      plannedDate: String(form.get("plannedDate") ?? ""),
      arrivalDate: String(form.get("arrivalDate") ?? ""),
      airline: String(form.get("airline") ?? "").trim(),
      flightNumber: String(form.get("flightNumber") ?? "").trim(),
      departureAirport: journeyMode === "flight" ? departureAirport.toUpperCase() : departureAirport,
      arrivalAirport: journeyMode === "flight" ? arrivalAirport.toUpperCase() : arrivalAirport,
      departureTime: String(form.get("departureTime") ?? ""),
      arrivalTime: String(form.get("arrivalTime") ?? ""),
    });
    onClose();
  }

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="place-dialog flight-dialog" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="flight-plan-title" tabIndex={-1}>
        <header>
          <span className="dialog-step">{copy.label}</span>
          <button className="icon-button" onClick={onClose} aria-label="Close" type="button"><X size={20} /></button>
        </header>
        <p className="eyebrow"><JourneyIcon mode={journeyMode} size={13} /> Travel day</p>
        <h2 id="flight-plan-title">{flight ? copy.edit : copy.add}</h2>
        <FlightArcMap arcs={previewArcs} className="flight-dialog-map" showLabel />
        <form className="flight-form" onSubmit={submit}>
          {journeyMode !== "flight" ? (
            <div className="coach-lookup">
              {cities.length < 2 ? <p className="transit-help">Add at least two cities to look up a coach or train.</p> : null}
              {coachable && fromCity && toCity ? (
                <>
                  <div className="transit-source" role="group" aria-label="Transit network">
                    <button type="button" aria-pressed={source === "eu"} className={source === "eu" ? "active" : ""} onClick={() => setSource("eu")}>Europe</button>
                    <button type="button" aria-pressed={source === "us"} className={source === "us" ? "active" : ""} onClick={() => setSource("us")}>North America</button>
                  </div>
                  <div className="flight-form-grid">
                    <label className="field-label">
                      <span>Coach from</span>
                      <select aria-label="Coach from" value={resolvedFromId} onChange={(event) => { const nextFrom = event.target.value; setFromCityId(nextFrom); if (nextFrom === resolvedToId) setToCityId(cities.find((city) => city.id !== nextFrom)?.id ?? ""); }}>
                        {cities.map((city) => <option key={city.id} value={city.id}>{city.name}</option>)}
                      </select>
                    </label>
                    <label className="field-label">
                      <span>Coach to</span>
                      <select aria-label="Coach to" value={resolvedToId} onChange={(event) => setToCityId(event.target.value)}>
                        {cities.filter((city) => city.id !== resolvedFromId).map((city) => <option key={city.id} value={city.id}>{city.name}</option>)}
                      </select>
                    </label>
                  </div>
                  <p className="transit-help">{source === "eu" ? "FlixBus and FlixTrain between these cities. No fares." : "Greyhound between these cities. No fares."}</p>
                  <div className="transit-options">
                    <button className="button button-ghost" disabled={shownLookup?.status === "loading"} onClick={() => void findCoaches()} type="button">
                      <Search size={15} /> {shownLookup?.status === "loading" ? "Finding coaches…" : "Find coaches"}
                    </button>
                    {shownLookup?.status === "error" ? (
                      <>
                        <p className="transit-help" role="status">{shownLookup.message || "Couldn’t load the Fernbus timetable."}</p>
                        {shownLookup.nextDate ? <button className="button button-ghost" onClick={() => { const nextDate = shownLookup.nextDate; if (!nextDate) return; setPlannedDate(nextDate); void findCoaches(nextDate); }} type="button">Search {shownLookup.nextDate}</button> : null}
                      </>
                    ) : null}
                    {shownLookup?.status === "done" && !shownLookup.options.length ? <p className="transit-help" role="status">No direct or one-change coach that day.</p> : null}
                    {shownLookup?.status === "done" && shownLookup.options.length ? (
                      <>
                        <p className="transit-help">Fernbus timetable for {plannedDate}. No fares.</p>
                        <ul className="transit-option-list" aria-label="Coach options">
                          {shownLookup.options.map((option, index) => {
                            const line = rideSteps(option).map((step) => step.line).filter(Boolean).join(" ");
                            return (
                              <li key={index}>
                                <button className="transit-option" onClick={() => chooseOption(option)} type="button" aria-label={`Use ${line} ${option.departs ?? ""} → ${option.arrives ?? ""}`.trim()}>
                                  <span className="transit-option-head">
                                    <strong>{option.minutes} min</strong>
                                    {option.departs && option.arrives ? <span>{option.departs} → {option.arrives}</span> : null}
                                    <span>{option.transfers ? `${option.transfers} transfer${option.transfers > 1 ? "s" : ""}` : "Direct"}</span>
                                  </span>
                                  <span className="transit-option-steps">
                                    {rideSteps(option).map((step, stepIndex) => <span className="transit-step-line" key={stepIndex}>{step.vehicle} {step.line}</span>)}
                                  </span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </>
                    ) : null}
                    <a className="transit-compare" href={FERNBUS_URL} target="_blank" rel="noreferrer">Open the Fernbus timetable <ExternalLink size={14} /></a>
                  </div>
                </>
              ) : null}
            </div>
          ) : null}
          <div className="flight-form-grid">
            <label className="field-label"><span>Departs date</span><input name="plannedDate" onChange={(event) => setPlannedDate(event.target.value)} required type="date" value={plannedDate} /></label>
            <label className="field-label"><span>Arrives date</span><input name="arrivalDate" onChange={(event) => setArrivalDate(event.target.value)} required type="date" value={arrivalDate} /></label>
          </div>
          <div className="flight-form-grid">
            <label className="field-label"><span>{copy.operator} <small>Optional</small></span><input name="airline" onChange={(event) => setAirline(event.target.value)} placeholder={copy.operatorPlaceholder} value={airline} /></label>
            <label className="field-label"><span>{copy.number} <small>Optional</small></span><input name="flightNumber" onChange={(event) => setFlightNumber(event.target.value)} placeholder={copy.numberPlaceholder} value={flightNumber} /></label>
          </div>
          <div className={`flight-form-grid${journeyMode === "flight" ? " flight-route-fields" : ""}`}>
            <label className="field-label">
              <span>From</span>
              <input
                maxLength={journeyMode === "flight" ? 3 : 80}
                name="departureAirport"
                onChange={(event) => setFromCode(event.target.value)}
                placeholder={copy.fromPlaceholder}
                required
                value={fromCode}
              />
            </label>
            <label className="field-label">
              <span>To</span>
              <input
                maxLength={journeyMode === "flight" ? 3 : 80}
                name="arrivalAirport"
                onChange={(event) => setToCode(event.target.value)}
                placeholder={copy.toPlaceholder}
                required
                value={toCode}
              />
            </label>
          </div>
          <div className="flight-form-grid">
            <label className="field-label"><span>Departs</span><input name="departureTime" onChange={(event) => setDepartureTime(event.target.value)} required type="time" value={departureTime} /></label>
            <label className="field-label"><span>Arrives</span><input name="arrivalTime" onChange={(event) => setArrivalTime(event.target.value)} required type="time" value={arrivalTime} /></label>
          </div>
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          <div className="flight-dialog-actions">
            {flight && onDelete ? <button className="button button-ghost" onClick={() => { onDelete(flight.id); onClose(); }} type="button">{copy.remove}</button> : <span />}
            <button className="button button-ink" type="submit">{flight ? copy.save : copy.create}</button>
          </div>
        </form>
      </section>
    </div>
  );
}
