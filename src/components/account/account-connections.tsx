"use client";

import { Check, Copy, Plug } from "lucide-react";
import { useState, useTransition } from "react";
import { disconnectConnectedApp } from "@/app/account/connection-actions";
import { unwrap } from "@/lib/action-result";
import type { AppConnection } from "@/lib/connect/connections";

export function AccountConnections({ address, connections, demo }: { address: string | null; connections: AppConnection[]; demo: boolean }) {
  return (
    <section className="account-assistant" id="connected-apps" aria-labelledby="account-connections-title">
      <header className="account-section-head">
        <span className="assistant-mark" aria-hidden="true"><Plug size={16} /></span>
        <div>
          <h2 id="account-connections-title">Connected apps</h2>
          <p>Use Tripboard inside Claude or ChatGPT, on the plan you already have there. They can read your trips and send drafts, and nothing changes until someone on the trip applies one.</p>
        </div>
      </header>
      {address ? <ConnectSteps address={address} /> : null}
      {connections.length ? (
        <ul className="account-keys">{connections.map((connection) => <ConnectionRow connection={connection} key={connection.clientId} />)}</ul>
      ) : null}
      {!address ? <p className="account-empty">{demo ? "Connecting apps needs a live account." : "Connecting apps is switched off on this server right now."}</p> : null}
    </section>
  );
}

function ConnectSteps({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // The address stays selectable when the browser blocks copying.
    }
  }

  return (
    <div className="connect-setup">
      <p className="connect-label" id="connect-address-label">Tripboard&rsquo;s address for apps</p>
      <div className="connect-address">
        <code aria-labelledby="connect-address-label">{address}</code>
        <button className="button button-small button-ink" onClick={() => void copy()} type="button">{copied ? <Check aria-hidden="true" size={14} /> : <Copy aria-hidden="true" size={14} />} <span aria-live="polite">{copied ? "Copied" : "Copy"}</span></button>
      </div>
      <details>
        <summary>Connect Claude</summary>
        <ol>
          <li>In Claude, open Settings, then Connectors.</li>
          <li>Choose Add custom connector and paste the address.</li>
          <li>Choose Connect, sign in to Tripboard and tap Allow.</li>
        </ol>
        <p>Works on every Claude plan. The free plan has room for one custom connector.</p>
      </details>
      <details>
        <summary>Connect ChatGPT</summary>
        <ol>
          <li>On the ChatGPT website, a workspace admin opens the settings for apps and creates a custom app.</li>
          <li>Paste the address and choose OAuth for sign-in.</li>
          <li>Connect it, sign in to Tripboard and tap Allow.</li>
        </ol>
        <p>ChatGPT only allows custom apps on Business, Enterprise and Edu workspaces for now.</p>
      </details>
    </div>
  );
}

function ConnectionRow({ connection }: { connection: AppConnection }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function disconnect() {
    setError("");
    setConfirming(false);
    startTransition(async () => {
      try {
        await unwrap(disconnectConnectedApp(connection.clientId));
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Couldn’t disconnect it. Try again.");
      }
    });
  }

  return (
    <li className="account-key">
      <div className="account-key-head">
        <div>
          <strong>{connection.name}</strong>
          <p>{connection.canDraft ? "Reads trips and sends drafts" : "Reads trips"} · {connection.from} · since {new Date(connection.connectedAt).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}</p>
        </div>
        {confirming ? (
          <span className="account-confirm">
            Disconnect?
            <button className="text-danger" onClick={disconnect} type="button">Disconnect</button>
            <button onClick={() => setConfirming(false)} type="button">Cancel</button>
          </span>
        ) : (
          <span className="account-key-actions"><button className="account-link-button" disabled={pending} onClick={() => setConfirming(true)} type="button">{pending ? "Disconnecting…" : "Disconnect"}</button></span>
        )}
      </div>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
    </li>
  );
}
