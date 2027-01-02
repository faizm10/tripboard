"use client";

import { ArrowUpRight, Check, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { getClaudeConnection } from "@/app/account/connection-actions";
import { AddToClaude, ClaudeExamples, ConnectAddress } from "@/components/connect/claude-guide";
import { unwrap } from "@/lib/action-result";
import { CLAUDE_CHAT_URL, CLAUDE_PLANS_NOTE, CLAUDE_STEPS, type ClaudeConnection } from "@/lib/connect/claude-guide";

/** How to plan this trip by chatting in Claude: connecting it once, then what to say. */
export function ClaudeDialog({ demo, onClose, tripTitle }: { demo: boolean; onClose: () => void; tripTitle: string }) {
  const dialogRef = useRef<HTMLElement>(null);
  const [connection, setConnection] = useState<ClaudeConnection | null>(null);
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
    const load = () => {
      unwrap(getClaudeConnection())
        .then((found) => { if (active) { setConnection(found); setError(""); } })
        .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Couldn’t check your Claude connection."); });
    };
    load();
    // Connecting happens in another tab, so look again when the person comes back.
    window.addEventListener("focus", load);
    return () => { active = false; window.removeEventListener("focus", load); };
  }, [demo]);

  const connected = connection !== null && connection.status !== "none";
  return (
    <div className="dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="invite-dialog claude-dialog" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="claude-title" tabIndex={-1}>
        <header>
          <div>
            <p className="eyebrow">Plan with Claude</p>
            <h2 id="claude-title">Chat in Claude, plan it here.</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close Claude guide" type="button"><X size={18} /></button>
        </header>
        <p>Claude can read your trips and draft new places, day notes, agenda text and costs. Drafts wait here, and nothing changes until someone on the trip applies one.</p>

        {error ? <p className="form-error" role="alert">{error}</p> : null}
        {demo ? <p className="claude-status">To connect Claude, <Link href="/sign-up">make an account</Link> and start your own trip.</p>
          : !connection ? (error ? null : <p className="claude-status" role="status">Checking your connection…</p>)
          : connected ? (
            <p className="claude-status" role="status"><Check aria-hidden="true" size={16} /> {connection.status === "ready" ? "Claude is connected." : "Claude is connected, but it can only read trips. To let it send drafts, disconnect it on your account page and connect it again."}</p>
          ) : connection.address ? (
            <div className="claude-setup">
              <h3>Connect it once</h3>
              <ol>{CLAUDE_STEPS.map((step) => <li key={step}>{step}</li>)}</ol>
              <AddToClaude address={connection.address} />
              <details className="claude-manual">
                <summary>Add it by hand instead</summary>
                <p>On claude.ai, open Connectors. Choose Add, then Add custom connector, and paste this address.</p>
                <ConnectAddress address={connection.address} />
              </details>
              <p className="connect-note">{CLAUDE_PLANS_NOTE}</p>
            </div>
          ) : <p className="claude-status">Connecting apps is switched off on this server right now.</p>}

        <ClaudeExamples connected={connection?.status === "ready"} tripTitle={tripTitle} />
        <div className="claude-links">
          {connected ? <a className="button button-ink" href={CLAUDE_CHAT_URL} rel="noreferrer" target="_blank">Open Claude <ArrowUpRight aria-hidden="true" size={15} /></a> : null}
          {demo ? null : <Link href="/account#connected-apps">Manage connected apps</Link>}
        </div>
      </section>
    </div>
  );
}
