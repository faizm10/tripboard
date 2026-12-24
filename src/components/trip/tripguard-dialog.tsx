"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, CloudSun, Info, X } from "lucide-react";
import { dismissIncident } from "@/app/trips/group-actions";
import { unwrap } from "@/lib/action-result";
import { relativeTime, sortIncidents, type TripGuardIncident, type TripGuardView } from "@/lib/tripguard/view";

const SEVERITY_ICON = { critical: AlertTriangle, warning: AlertTriangle, info: Info } as const;

export function TripGuardDialog({ demo, onClose, tripId, view }: { demo: boolean; onClose: () => void; tripId: string; view: TripGuardView }) {
  const dialogRef = useRef<HTMLElement>(null);
  const [incidents, setIncidents] = useState<TripGuardIncident[]>(() => sortIncidents(view.incidents));
  const [error, setError] = useState("");
  const [now] = useState(() => Date.now());

  useEffect(() => {
    dialogRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  const open = incidents.filter((incident) => incident.status === "open");
  const closed = incidents.filter((incident) => incident.status !== "open");
  const conditions = [...view.checks].sort((left, right) => left.kind.localeCompare(right.kind) || (left.label ?? "").localeCompare(right.label ?? ""));

  async function dismiss(incident: TripGuardIncident) {
    setError("");
    const previous = incidents;
    setIncidents((current) => current.map((item) => item.id === incident.id ? { ...item, status: "dismissed" } : item));
    try {
      await unwrap(dismissIncident(tripId, incident.id));
    } catch (caught) {
      setIncidents(previous);
      setError(caught instanceof Error ? caught.message : "Couldn’t dismiss that alert.");
    }
  }

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="invite-dialog tripguard-dialog" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="tripguard-title" tabIndex={-1}>
        <header>
          <div>
            <p className="eyebrow">TripGuard</p>
            <h2 id="tripguard-title">{open.length ? `${open.length} thing${open.length === 1 ? "" : "s"} to look at.` : "Nothing needs you right now."}</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close" type="button"><X size={20} /></button>
        </header>

        {!view.enabled ? <p className="tripguard-note">TripGuard checks are switched off on this Tripboard right now.</p> : null}
        {error ? <p className="form-error" role="alert">{error}</p> : null}

        {open.length ? (
          <ul className="tripguard-incidents">
            {open.map((incident) => {
              const Icon = SEVERITY_ICON[incident.severity];
              return (
                <li className={`tripguard-incident ${incident.severity}`} key={incident.id}>
                  <Icon aria-hidden="true" size={16} />
                  <div>
                    <strong>{incident.title}</strong>
                    {incident.detail ? <p>{incident.detail}</p> : null}
                    <small>Found {relativeTime(incident.detectedAt, now)}</small>
                  </div>
                  {demo ? null : <button className="secondary-button" onClick={() => dismiss(incident)} type="button">Dismiss</button>}
                </li>
              );
            })}
          </ul>
        ) : null}

        <section className="tripguard-section">
          <h3><CloudSun aria-hidden="true" size={15} /> Weather and travel advice</h3>
          {conditions.length ? (
            <ul className="tripguard-checks">
              {conditions.map((check) => (
                <li key={check.subjectKey}>
                  <div>
                    <strong>{check.kind === "weather" ? `Weather in ${check.label ?? "a city"}` : `Travel advice for ${check.label ?? "a country"}`}</strong>
                    <small>{check.lastError ?? (check.lastCheckedAt ? `${check.summary ?? "Checked"} · checked ${relativeTime(check.lastCheckedAt, now)}` : "First check is on its way")}</small>
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="tripguard-note">TripGuard checks the forecast for each city in the week before you arrive, and government travel advice for each country in the two months before you go.</p>}
        </section>

        {closed.length ? (
          <section className="tripguard-section">
            <h3><CheckCircle2 aria-hidden="true" size={15} /> Recently settled</h3>
            <ul className="tripguard-history">
              {closed.map((incident) => <li key={incident.id}><span>{incident.title}</span><small>{incident.status === "dismissed" ? "Dismissed" : "Resolved"} · {relativeTime(incident.detectedAt, now)}</small></li>)}
            </ul>
          </section>
        ) : null}
      </section>
    </div>
  );
}
