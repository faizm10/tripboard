"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarPlus, Copy, Download, X } from "lucide-react";
import { createCalendarFeed, getCalendarFeed, removeCalendarFeed } from "@/app/trips/group-actions";
import { unwrap } from "@/lib/action-result";
import type { FeedLayout } from "@/lib/itinerary";

/** The addresses each calendar app opens to subscribe to a feed. */
export function subscribeLinks(feedUrl: string) {
  const webcal = feedUrl.replace(/^https?:/, "webcal:");
  return [
    { label: "Google Calendar", href: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}` },
    { label: "Apple Calendar", href: webcal },
    { label: "Outlook", href: `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(feedUrl)}` },
  ];
}

export function CalendarDialog({ demo, onClose, tripId }: { demo: boolean; onClose: () => void; tripId: string }) {
  const dialogRef = useRef<HTMLElement>(null);
  const [path, setPath] = useState<string | null>(null);
  const [loading, setLoading] = useState(!demo);
  const [busy, setBusy] = useState(false);
  const [layout, setLayout] = useState<FeedLayout>("items");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    dialogRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  useEffect(() => {
    if (demo) return;
    let active = true;
    unwrap(getCalendarFeed(tripId))
      .then((feed) => { if (active) setPath(feed.path); })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Couldn’t load your calendar link."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [demo, tripId]);

  async function change(action: typeof createCalendarFeed, done: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      setPath((await unwrap(action(tripId))).path);
      setMessage(done);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "That didn’t work. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  const feedUrl = path ? `${window.location.origin}${path}${layout === "trip" ? "?view=trip" : ""}` : "";

  async function copy() {
    setError("");
    try {
      await navigator.clipboard.writeText(feedUrl);
      setMessage("Link copied");
    } catch {
      setMessage("");
      setError("Couldn’t copy the link. Select it and copy it yourself.");
    }
  }

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="invite-dialog calendar-dialog" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="calendar-title" tabIndex={-1}>
        <header>
          <div>
            <p className="eyebrow">Add to calendar</p>
            <h2 id="calendar-title">Keep this trip in your calendar.</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close calendar" type="button"><X size={18} /></button>
        </header>

        {demo ? <p>Live calendar links work on your own trips. You can still download a copy of this one.</p> : path ? (
          <>
            <div className="invite-mode" role="group" aria-label="How the trip appears">
              <button aria-pressed={layout === "items"} className={layout === "items" ? "active" : ""} onClick={() => setLayout("items")} type="button">Separate events</button>
              <button aria-pressed={layout === "trip"} className={layout === "trip" ? "active" : ""} onClick={() => setLayout("trip")} type="button">One event for the trip</button>
            </div>
            <div className="calendar-apps">
              {subscribeLinks(feedUrl).map((app) => (
                <a className="button button-ghost" href={app.href} key={app.label} rel="noreferrer" target={app.href.startsWith("https:") ? "_blank" : undefined}><CalendarPlus size={15} /> {app.label}</a>
              ))}
            </div>
            <label className="calendar-link">
              <span>Or paste this link into another calendar app</span>
              <span><input onFocus={(event) => event.target.select()} readOnly value={feedUrl} /><button className="button button-ghost" onClick={copy} type="button"><Copy size={14} /> Copy</button></span>
            </label>
            <p>Changes reach your calendar when the app next checks, which can take a day or more. Keep this link to yourself: anyone who has it can see the trip’s dates, bookings and places. Notes are left out.</p>
            <div className="calendar-manage">
              <button disabled={busy} onClick={() => change(createCalendarFeed, "New link ready. Add it to your calendar again, because the old one has stopped working.")} type="button">Replace link</button>
              <button disabled={busy} onClick={() => change(removeCalendarFeed, "Link turned off")} type="button">Turn off link</button>
            </div>
          </>
        ) : (
          <>
            <p>Get a private link for Google Calendar, Apple Calendar or Outlook. When the trip changes, your calendar follows.</p>
            <button className="button button-ink button-full" disabled={busy || loading} onClick={() => change(createCalendarFeed, "")} type="button">{loading ? "Loading…" : busy ? "Making your link…" : "Make my calendar link"}</button>
          </>
        )}

        {message ? <p className="invite-message" role="status">{message}</p> : null}
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <a className="calendar-download" href={`/trips/${tripId}/calendar`}><Download size={14} /> Download a one-time copy, with notes</a>
      </section>
    </div>
  );
}
