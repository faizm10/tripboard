"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { claimTripDraft, dismissTripDraft, reopenTripDraft } from "@/app/trips/draft-actions";
import { ChangesCard, type ApplyResult } from "@/components/trip/trip-assistant";
import { unwrap } from "@/lib/action-result";
import type { ProposedChanges } from "@/lib/assistant/tools";
import type { TripDraft } from "@/lib/connect/drafts";
import { relativeTime } from "@/lib/tripguard/view";

const NO_LABELS = new Map();

/** Drafts sent by Claude, ChatGPT and other connected apps, with the same tick-and-apply card as Ask AI. */
export function TripDraftsDialog({ drafts, onApply, onClose, onDecided, tripId }: {
  drafts: TripDraft[];
  onApply: (changes: ProposedChanges) => Promise<ApplyResult>;
  onClose: () => void;
  /** Called once a draft is applied or dismissed, so the trip page stops counting it. */
  onDecided: (draftId: string) => void;
  tripId: string;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  // Applied drafts stay in view until the dialog closes, so people can read what saved.
  const [shown, setShown] = useState(drafts);
  const [applied, setApplied] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [now] = useState(() => Date.now());

  useEffect(() => {
    dialogRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  async function apply(draft: TripDraft, picked: ProposedChanges) {
    await unwrap(claimTripDraft(tripId, draft.id));
    const result = await onApply(picked).catch((): ApplyResult => ({ applied: 0, failed: ["these changes"] }));
    if (!result.applied && result.failed.length) {
      await unwrap(reopenTripDraft(tripId, draft.id));
      return result;
    }
    setApplied((current) => new Set(current).add(draft.id));
    onDecided(draft.id);
    return result;
  }

  async function dismiss(draft: TripDraft) {
    setError("");
    try {
      await unwrap(dismissTripDraft(tripId, draft.id));
      setShown((current) => current.filter((item) => item.id !== draft.id));
      onDecided(draft.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn’t dismiss that draft.");
    }
  }

  const waiting = shown.filter((draft) => !applied.has(draft.id)).length;
  return (
    <div className="dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="invite-dialog trip-drafts-dialog" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="trip-drafts-title" tabIndex={-1}>
        <header>
          <div>
            <p className="eyebrow">From connected apps</p>
            <h2 id="trip-drafts-title">{waiting ? `${waiting} draft${waiting === 1 ? "" : "s"} to review.` : "No drafts waiting."}</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close" type="button"><X size={20} /></button>
        </header>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <ul className="trip-drafts">
          {shown.map((draft) => (
            <li key={draft.id}>
              <div className="trip-draft-meta">
                <p><strong>{draft.appName}</strong> for {draft.sentBy} · {relativeTime(draft.createdAt, now)}</p>
                {applied.has(draft.id) ? null : <button className="account-link-button" onClick={() => void dismiss(draft)} type="button">Dismiss</button>}
              </div>
              {draft.stale && !applied.has(draft.id) ? <p className="trip-draft-stale">The trip has changed since this was drafted. Check it still fits before you apply it.</p> : null}
              <ChangesCard changes={draft.changes} labels={NO_LABELS} onApply={(picked) => apply(draft, picked)} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
