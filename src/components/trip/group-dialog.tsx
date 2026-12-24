"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Pencil, Users, X } from "lucide-react";
import { saveMyPreferences } from "@/app/trips/group-actions";
import { unwrap } from "@/lib/action-result";
import {
  DIET_OPTIONS,
  EMPTY_PREFERENCES,
  formatBudget,
  INTEREST_OPTIONS,
  isEmptyPreferences,
  PACE_LABELS,
  PACES,
  uniqueTags,
  type Preferences,
  type TravelerPreferences,
} from "@/lib/preferences";

function summaryChips(preferences: Preferences) {
  return [
    ...preferences.diet,
    ...preferences.interests.slice(0, 4),
    preferences.pace ? `${preferences.pace[0].toUpperCase()}${preferences.pace.slice(1)} pace` : "",
    preferences.budget ? `${formatBudget(preferences.budget)} budget` : "",
    preferences.availability ? `Free ${preferences.availability.from} – ${preferences.availability.to}` : "",
  ].filter(Boolean);
}

function TagPicker({ label, options, value, onChange }: { label: string; options: readonly string[]; value: string[]; onChange: (next: string[]) => void }) {
  const [custom, setCustom] = useState("");
  const selected = new Set(value.map((item) => item.toLowerCase()));
  const extras = value.filter((item) => !options.some((option) => option.toLowerCase() === item.toLowerCase()));
  const toggle = (item: string) => onChange(selected.has(item.toLowerCase()) ? value.filter((existing) => existing.toLowerCase() !== item.toLowerCase()) : [...value, item]);
  return (
    <fieldset className="group-tags">
      <legend>{label}</legend>
      <div>
        {[...options, ...extras].map((option) => (
          <button aria-pressed={selected.has(option.toLowerCase())} className={selected.has(option.toLowerCase()) ? "active" : ""} key={option} onClick={() => toggle(option)} type="button">{option}</button>
        ))}
      </div>
      <input
        aria-label={`Add your own ${label.toLowerCase()}`}
        maxLength={40}
        onChange={(event) => setCustom(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || !custom.trim()) return;
          event.preventDefault();
          onChange(uniqueTags([...value, custom]));
          setCustom("");
        }}
        placeholder="Add your own and press Enter"
        value={custom}
      />
    </fieldset>
  );
}

export function GroupDialog({
  demo,
  onClose,
  travelers,
  tripId,
  tripCurrency,
  viewerId,
}: {
  demo: boolean;
  onClose: () => void;
  travelers: TravelerPreferences[];
  tripId: string;
  tripCurrency: string;
  viewerId?: string;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  const mine = travelers.find((traveler) => traveler.userId === viewerId);
  const [editing, setEditing] = useState(Boolean(mine && mine.source === "none"));
  const [draft, setDraft] = useState<Preferences>(mine?.preferences ?? EMPTY_PREFERENCES);
  const [budgetText, setBudgetText] = useState(mine?.preferences.budget ? String(mine.preferences.budget.amountCents / 100) : "");
  const [saveAsDefault, setSaveAsDefault] = useState(mine?.source !== "trip");
  const [state, setState] = useState<{ status: "idle" | "saving" | "saved" | "error"; message?: string }>({ status: "idle" });
  const [shown, setShown] = useState(travelers);

  useEffect(() => {
    dialogRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  async function save() {
    const amount = Number(budgetText);
    const budget = budgetText.trim() && Number.isFinite(amount) && amount > 0 ? { amountCents: Math.round(amount * 100), currency: draft.budget?.currency ?? tripCurrency } : null;
    const preferences: Preferences = { ...draft, budget };
    setState({ status: "saving" });
    try {
      const saved = await unwrap(saveMyPreferences({ tripId, preferences, saveAsDefault }));
      setShown((current) => current.map((traveler) => (traveler.userId === viewerId ? { ...traveler, preferences: saved.preferences as Preferences, source: "trip" } : traveler)));
      setState({ status: "saved", message: "Saved for this trip" });
      setEditing(false);
    } catch (reason) {
      setState({ status: "error", message: reason instanceof Error ? reason.message : "Couldn’t save your preferences." });
    }
  }

  const filled = shown.filter((traveler) => !isEmptyPreferences(traveler.preferences)).length;

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="invite-dialog group-dialog" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="group-title" tabIndex={-1}>
        <header>
          <div>
            <p className="eyebrow">The group</p>
            <h2 id="group-title">Who’s coming, and what they want.</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close group" type="button"><X size={18} /></button>
        </header>

        <p className="group-progress"><Users size={14} /> {filled} of {shown.length} {shown.length === 1 ? "traveller has" : "travellers have"} shared preferences. Ask AI plans around everyone’s.</p>

        <ul className="group-list">
          {shown.map((traveler) => {
            const chips = summaryChips(traveler.preferences);
            return (
              <li key={traveler.userId}>
                <div>
                  <strong>{traveler.name}{traveler.userId === viewerId ? " (you)" : ""}</strong>
                  {chips.length ? <span className="group-chips">{chips.map((chip) => <small key={chip}>{chip}</small>)}</span> : <em>No preferences yet</em>}
                  {traveler.preferences.mobility ? <span className="group-note">Mobility: {traveler.preferences.mobility}</span> : null}
                  {traveler.preferences.notes ? <span className="group-note">{traveler.preferences.notes}</span> : null}
                </div>
                {traveler.userId === viewerId && !editing && !demo ? (
                  <button className="button button-small" onClick={() => setEditing(true)} type="button"><Pencil size={13} /> Edit</button>
                ) : null}
              </li>
            );
          })}
        </ul>

        {editing && !demo ? (
          <form className="group-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
            <TagPicker label="Diet" onChange={(diet) => setDraft({ ...draft, diet })} options={DIET_OPTIONS} value={draft.diet} />
            <TagPicker label="Interests" onChange={(interests) => setDraft({ ...draft, interests })} options={INTEREST_OPTIONS} value={draft.interests} />
            <fieldset className="group-pace">
              <legend>Pace</legend>
              {PACES.map((pace) => (
                <label key={pace}><input checked={draft.pace === pace} name="pace" onChange={() => setDraft({ ...draft, pace })} type="radio" /> {PACE_LABELS[pace]}</label>
              ))}
            </fieldset>
            <div className="group-row">
              <label className="field-label">
                <span>My budget for the trip ({draft.budget?.currency ?? tripCurrency})</span>
                <input inputMode="decimal" min="0" onChange={(event) => setBudgetText(event.target.value)} placeholder="e.g. 1500" type="number" value={budgetText} />
              </label>
            </div>
            <div className="group-row">
              <label className="field-label">
                <span>I can travel from</span>
                <input onChange={(event) => setDraft({ ...draft, availability: event.target.value ? { from: event.target.value, to: draft.availability?.to && draft.availability.to >= event.target.value ? draft.availability.to : event.target.value } : null })} type="date" value={draft.availability?.from ?? ""} />
              </label>
              <label className="field-label">
                <span>until</span>
                <input disabled={!draft.availability} min={draft.availability?.from} onChange={(event) => draft.availability && setDraft({ ...draft, availability: { ...draft.availability, to: event.target.value || draft.availability.from } })} type="date" value={draft.availability?.to ?? ""} />
              </label>
            </div>
            <label className="field-label">
              <span>Mobility or access needs</span>
              <input maxLength={200} onChange={(event) => setDraft({ ...draft, mobility: event.target.value })} placeholder="e.g. no long walks, step-free" value={draft.mobility} />
            </label>
            <label className="field-label">
              <span>Anything else</span>
              <textarea maxLength={500} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} placeholder="e.g. early riser, must see a football match" rows={2} value={draft.notes} />
            </label>
            <label className="group-default"><input checked={saveAsDefault} onChange={(event) => setSaveAsDefault(event.target.checked)} type="checkbox" /> Use these for my future trips too</label>
            <footer>
              {state.status === "error" ? <p className="assistant-changes-status error" role="status">{state.message}</p> : null}
              <button className="button button-small" onClick={() => setEditing(false)} type="button">Cancel</button>
              <button className="button button-ink button-small" disabled={state.status === "saving"} type="submit">{state.status === "saving" ? "Saving…" : "Save preferences"}</button>
            </footer>
          </form>
        ) : null}
        {state.status === "saved" ? <p className="assistant-changes-status" role="status"><Check size={13} /> {state.message}</p> : null}
        {demo ? <p className="group-note">Sign in and create a trip to share your preferences with your group.</p> : null}
      </section>
    </div>
  );
}
