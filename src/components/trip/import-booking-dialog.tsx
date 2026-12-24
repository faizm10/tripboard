"use client";

import type { BookingExtras } from "@/lib/booking-details";
import { BedDouble, ClipboardPaste, Copy, FileUp, Inbox, Loader2, X } from "lucide-react";
import { closeInboundMessage, getForwardingAddress } from "@/app/trips/group-actions";
import { unwrap } from "@/lib/action-result";
import type { InboundSummary, TripInbox } from "@/lib/inbound/store";
import { useEffect, useState } from "react";
import { JourneyIcon, type FlightDraft } from "@/components/trip/flight-plan-dialog";
import type { HotelStayDraft } from "@/components/trip/hotel-stay-dialog";
import type { ImportedBookings, ImportedHotel, ImportedJourney } from "@/lib/booking-import";
import type { CityStop } from "@/lib/types";

function dayLabel(date: string) {
  return new Date(`${date}T00:00:00.000Z`).toLocaleDateString("en", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

const hasTimes = (journey: ImportedJourney) => Boolean(journey.departureTime && journey.arrivalTime);

export function ImportBookingDialog({ cities, inbox, onAddHotel, onAddJourney, onClose, tripId, tripStart }: {
  cities: CityStop[];
  /** Forwarding address and emails waiting for review; omitted in demo trips. */
  inbox?: TripInbox;
  tripId?: string;
  onAddHotel: (stay: HotelStayDraft, extras?: BookingExtras) => void;
  onAddJourney: (journey: FlightDraft, extras?: BookingExtras) => void;
  onClose: () => void;
  tripStart?: string;
}) {
  const [text, setText] = useState("");
  const [reading, setReading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [found, setFound] = useState<ImportedBookings | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [address, setAddress] = useState(inbox?.address ?? null);
  const [messages, setMessages] = useState<InboundSummary[]>(inbox?.messages ?? []);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  async function read(file?: File) {
    setError("");
    setReading(true);
    try {
      const form = new FormData();
      if (file) { form.set("file", file); form.set("tripStart", tripStart ?? ""); }
      const response = file
        ? await fetch("/api/bookings/import-file", { method: "POST", body: form })
        : await fetch("/api/bookings/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, tripStart }) });
      const body = await response.json() as ImportedBookings & { error?: string };
      if (!response.ok) throw new Error(body.error || "Couldn’t read that confirmation.");
      if (!body.journeys.length && !body.hotels.length) throw new Error("No flights, trains, buses, or hotels found. Paste the whole email, including dates.");
      setFound(body);
      setPicked(new Set([...body.journeys.map((_, index) => `j${index}`), ...body.hotels.map((_, index) => `h${index}`)]));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn’t read that confirmation.");
    } finally {
      setReading(false);
    }
  }

  async function fetchAddress(rotate = false) {
    if (!tripId) return;
    setError("");
    try {
      const result = await unwrap(getForwardingAddress(tripId, rotate));
      setAddress(result.address);
      setCopied(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn’t make a forwarding address.");
    }
  }

  async function copyAddress() {
    if (!address) return;
    await navigator.clipboard?.writeText(address).catch(() => undefined);
    setCopied(true);
  }

  function review(message: InboundSummary) {
    if (!message.found) return;
    setFound(message.found);
    setReviewing(message.id);
    setPicked(new Set([...message.found.journeys.map((_, index) => `j${index}`), ...message.found.hotels.map((_, index) => `h${index}`)]));
  }

  async function closeMessage(id: string, status: "imported" | "dismissed") {
    if (!tripId) return;
    setMessages((current) => current.filter((message) => message.id !== id));
    await closeInboundMessage(tripId, id, status).catch(() => undefined);
  }

  function updateJourney(index: number, patch: Partial<ImportedJourney>) {
    setFound((current) => current && { ...current, journeys: current.journeys.map((journey, at) => at === index ? { ...journey, ...patch } : journey) });
  }

  function toggle(key: string) {
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  function cityFor(stay: ImportedHotel) {
    return cities.find((city) => city.startDate && city.endDate && city.startDate <= stay.startDate && city.endDate >= stay.startDate) ?? cities[0];
  }

  async function addPicked() {
    if (!found) return;
    const journeys = found.journeys.filter((journey, index) => picked.has(`j${index}`));
    const missingTimes = journeys.filter((journey) => !hasTimes(journey));
    if (missingTimes.length) { setError("Add departure and arrival times for the highlighted trips, or untick them."); return; }
    setAdding(true);
    setError("");
    const source = reviewing ? "email" : "paste";
    journeys.forEach(({ confirmationCode, ...journey }) => onAddJourney(journey, { confirmationCode, source }));
    const unplaced: string[] = [];
    for (const [index, stay] of found.hotels.entries()) {
      if (!picked.has(`h${index}`)) continue;
      const query = [stay.name, stay.address].filter(Boolean).join(", ");
      const response = await fetch(`/api/cities/geocode?q=${encodeURIComponent(query)}`).catch(() => null);
      const body = response?.ok ? await response.json() as { coordinates?: [number, number] | null } : null;
      if (!body?.coordinates) { unplaced.push(stay.name); continue; }
      onAddHotel({ cityId: cityFor(stay)?.id ?? null, name: stay.name, address: stay.address, coordinates: body.coordinates, startDate: stay.startDate, endDate: stay.endDate }, { confirmationCode: stay.confirmationCode, source });
    }
    setAdding(false);
    if (reviewing) { await closeMessage(reviewing, "imported"); setReviewing(null); }
    if (unplaced.length) {
      setError(`Added the rest. Couldn’t find ${unplaced.join(" and ")} on the map, so add ${unplaced.length === 1 ? "it" : "them"} from “Add hotel stay”.`);
      setFound(null);
      return;
    }
    onClose();
  }

  const count = picked.size;
  return <div className="dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section className="place-dialog import-dialog" role="dialog" aria-modal="true" aria-labelledby="import-title">
      <header><span className="dialog-step">Import bookings</span><button className="icon-button" onClick={onClose} aria-label="Close" type="button"><X size={20} /></button></header>
      <h2 id="import-title">{found ? "Here’s what we found" : "Paste a confirmation email"}</h2>
      {!found ? <>
        <p className="import-hint">Copy the whole email from your airline, rail, bus, or hotel booking and paste it here, or upload the PDF or calendar file they sent. Tripboard pulls out the dates, times, and places, and you check them before anything is added.</p>
        <textarea aria-label="Confirmation email" autoFocus className="import-text" maxLength={20_000} onChange={(event) => setText(event.target.value)} placeholder="Your booking is confirmed…" rows={9} value={text} />
        {inbox?.available && tripId ? <ForwardingBox address={address} copied={copied} messages={messages} onCopy={copyAddress} onDismiss={(id) => closeMessage(id, "dismissed")} onGetAddress={() => fetchAddress(false)} onReview={review} onRotate={() => fetchAddress(true)} /> : null}
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <div className="flight-dialog-actions"><label className={`button button-ghost import-upload${reading ? " disabled" : ""}`}><FileUp size={16} /> Upload PDF or .ics<input accept="application/pdf,.pdf,text/calendar,.ics,.txt,.eml" disabled={reading} hidden onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void read(file); }} type="file" /></label><button className="button button-ink" disabled={reading || text.trim().length < 20} onClick={() => read()} type="button">{reading ? <><Loader2 className="spin" size={16} /> Reading…</> : <><ClipboardPaste size={16} /> Find bookings</>}</button></div>
      </> : <>
        <ul className="import-results">
          {found.journeys.map((journey, index) => {
            const key = `j${index}`;
            const needsTimes = picked.has(key) && !hasTimes(journey);
            return <li className={needsTimes ? "needs-attention" : ""} key={key}>
              <label className="import-pick"><input checked={picked.has(key)} onChange={() => toggle(key)} type="checkbox" /><span className="flight-strip-icon"><JourneyIcon mode={journey.mode} /></span>
                <span><strong>{journey.departureAirport} → {journey.arrivalAirport}</strong><small>{dayLabel(journey.plannedDate)}{journey.arrivalDate !== journey.plannedDate ? ` – ${dayLabel(journey.arrivalDate)}` : ""}{journey.airline || journey.flightNumber ? ` · ${[journey.airline, journey.flightNumber].filter(Boolean).join(" ")}` : ""}</small></span>
              </label>
              <div className="import-times">
                <label><span>Departs</span><input onChange={(event) => updateJourney(index, { departureTime: event.target.value })} required type="time" value={journey.departureTime} /></label>
                <label><span>Arrives</span><input onChange={(event) => updateJourney(index, { arrivalTime: event.target.value })} required type="time" value={journey.arrivalTime} /></label>
              </div>
            </li>;
          })}
          {found.hotels.map((stay, index) => {
            const key = `h${index}`;
            return <li key={key}>
              <label className="import-pick"><input checked={picked.has(key)} onChange={() => toggle(key)} type="checkbox" /><span className="flight-strip-icon"><BedDouble size={16} /></span>
                <span><strong>{stay.name}</strong><small>{dayLabel(stay.startDate)}{stay.endDate !== stay.startDate ? ` – ${dayLabel(stay.endDate)}` : ""} · {stay.address || "Address not in the email"}</small></span>
              </label>
            </li>;
          })}
        </ul>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <div className="flight-dialog-actions">
          <button className="button button-ghost" onClick={() => { setFound(null); setReviewing(null); setError(""); }} type="button">{reviewing ? "Back" : "Paste something else"}</button>
          <button className="button button-ink" disabled={!count || adding} onClick={addPicked} type="button">{adding ? <><Loader2 className="spin" size={16} /> Adding…</> : `Add ${count} to trip`}</button>
        </div>
      </>}
    </section>
  </div>;
}

const INBOUND_STATUS: Record<InboundSummary["status"], string> = {
  received: "Reading…",
  ready: "Ready to review",
  empty: "No bookings found in it",
  rejected: "Not from someone on this trip, so it was ignored",
  failed: "Couldn’t be read",
};

function ForwardingBox({ address, copied, messages, onCopy, onDismiss, onGetAddress, onReview, onRotate }: {
  address: string | null;
  copied: boolean;
  messages: InboundSummary[];
  onCopy: () => void;
  onDismiss: (id: string) => void;
  onGetAddress: () => void;
  onReview: (message: InboundSummary) => void;
  onRotate: () => void;
}) {
  return <div className="import-forward">
    <p><Inbox aria-hidden="true" size={15} /> <strong>Or forward booking emails to this trip.</strong> Anyone on the trip can forward from the address they sign in with. Nothing is added until someone reviews it.</p>
    {address ? <div className="import-forward-address">
      <code>{address}</code>
      <button className="button button-ghost" onClick={onCopy} type="button"><Copy size={14} /> {copied ? "Copied" : "Copy"}</button>
      <button className="link-button" onClick={onRotate} type="button">New address</button>
    </div> : <button className="button button-ghost" onClick={onGetAddress} type="button">Get a forwarding address</button>}
    {messages.length ? <ul className="import-inbox">
      {messages.map((message) => <li key={message.id}>
        <div><strong>{message.subject || "(no subject)"}</strong><small>{message.fromAddress} · {message.error ?? INBOUND_STATUS[message.status]}</small></div>
        <span>
          {message.status === "ready" ? <button className="button button-ink" onClick={() => onReview(message)} type="button">Review</button> : null}
          {message.status !== "received" ? <button className="button button-ghost" onClick={() => onDismiss(message.id)} type="button">Dismiss</button> : null}
        </span>
      </li>)}
    </ul> : null}
  </div>;
}
