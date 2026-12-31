"use client";

import { Check, X } from "lucide-react";
import { useState } from "react";

export function ApproveApp({ canDraft, email, known, name, returnsTo }: { canDraft: boolean; email: string; known: boolean; name: string; returnsTo: string }) {
  const [busy, setBusy] = useState<"allow" | "cancel" | null>(null);
  const [error, setError] = useState("");

  async function answer(accept: boolean) {
    setBusy(accept ? "allow" : "cancel");
    setError("");
    try {
      const response = await fetch("/api/auth/oauth2/consent", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accept, oauth_query: window.location.search.slice(1) }),
      });
      const body = (await response.json().catch(() => ({}))) as { url?: string };
      if (!response.ok || !body.url) throw new Error();
      window.location.assign(body.url);
    } catch {
      setError("That didn’t go through. Go back to the app and try connecting again.");
      setBusy(null);
    }
  }

  return (
    <div className="auth-panel">
      <p className="eyebrow">Connect an app</p>
      <h1>Connect {name}?</h1>
      <p className="auth-lede">It will use Tripboard as <strong>{email}</strong>, for every trip you&rsquo;re on.</p>
      <ul className="connect-can">
        <li><Check aria-hidden="true" size={16} /> Read your trips: plans, places, travellers&rsquo; names, notes and the agenda</li>
        <li><Check aria-hidden="true" size={16} /> Search for places</li>
        {canDraft ? <li><Check aria-hidden="true" size={16} /> Send drafts that you or your group review before anything changes</li> : null}
        <li className="no"><X aria-hidden="true" size={16} /> It can&rsquo;t edit or delete trips, or invite people. Tripboard hides the booking codes and email addresses it recognises</li>
      </ul>
      <p className={known ? "connect-target" : "connect-target warn"}>
        {known ? <>You&rsquo;ll go back to <strong>{returnsTo}</strong>.</> : <>This sends you to <strong>{returnsTo}</strong>, which Tripboard doesn&rsquo;t recognise. The app chose its own name, so only allow it if you started this and trust that address.</>}
      </p>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <div className="connect-actions">
        <button className="button button-ink" disabled={busy !== null} onClick={() => void answer(true)} type="button">{busy === "allow" ? "Connecting…" : "Allow"}</button>
        <button className="secondary-button" disabled={busy !== null} onClick={() => void answer(false)} type="button">Cancel</button>
      </div>
      <p className="form-footnote">You can disconnect it any time from your account page.</p>
    </div>
  );
}
