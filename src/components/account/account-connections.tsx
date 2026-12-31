"use client";

import { Check, ChevronDown, Copy, Plug } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { disconnectConnectedApp } from "@/app/account/connection-actions";
import { unwrap } from "@/lib/action-result";
import type { KnownApp } from "@/lib/connect/config";
import type { AppConnection } from "@/lib/connect/connections";

/** An app without steps can't be connected by most people yet, so it shows as coming soon. */
const APP_STEPS: { app: KnownApp; name: string; steps?: string[]; note: string }[] = [
  {
    app: "claude",
    name: "Claude",
    steps: ["In Claude, open Settings, then Connectors.", "Choose Add custom connector and paste the address.", "Choose Connect, sign in to Tripboard and tap Allow."],
    note: "Works on every Claude plan. The free plan has room for one custom connector.",
  },
  {
    app: "chatgpt",
    name: "ChatGPT",
    note: "ChatGPT only allows custom apps on Business, Enterprise and Edu workspaces for now. If you have one, an admin can already add the address above.",
  },
];

/** Connecting happens in another tab or app, so look again whenever the person comes back to this one. */
function useRefreshOnReturn(enabled: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!enabled) return;
    let last = 0;
    const refresh = () => {
      // Coming back fires both events, and one look is enough.
      if (document.visibilityState !== "visible" || Date.now() - last < 1000) return;
      last = Date.now();
      router.refresh();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [enabled, router]);
}

export function AccountConnections({ address, connections, demo }: { address: string | null; connections: AppConnection[]; demo: boolean }) {
  useRefreshOnReturn(Boolean(address));
  const remaining = APP_STEPS.filter(({ app }) => !connections.some((connection) => connection.app === app));

  return (
    <section className="account-assistant" id="connected-apps" aria-labelledby="account-connections-title">
      <header className="account-section-head">
        <span className="assistant-mark" aria-hidden="true"><Plug size={16} /></span>
        <div>
          <h2 id="account-connections-title">Connected apps</h2>
          <p>Use Tripboard inside Claude, on the plan you already have there. Connected apps can read your trips and send drafts, and nothing changes until someone on the trip applies one.</p>
        </div>
      </header>
      {connections.length ? (
        <ul className="account-keys">{connections.map((connection) => <ConnectionRow connection={connection} key={connection.clientId} />)}</ul>
      ) : null}
      {address ? (
        connections.length ? (
          <details className="connect-more">
            <summary>Connect another app <ChevronDown aria-hidden="true" size={16} /></summary>
            <ConnectSteps address={address} apps={remaining} />
          </details>
        ) : <ConnectSteps address={address} apps={remaining} />
      ) : null}
      {!address ? <p className="account-empty">{demo ? "Connecting apps needs a live account." : "Connecting apps is switched off on this server right now."}</p> : null}
    </section>
  );
}

function ConnectSteps({ address, apps }: { address: string; apps: typeof APP_STEPS }) {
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
      {apps.length ? (
        <div className="connect-guides">
          {apps.map(({ app, name, steps, note }) => steps ? (
            <details key={app}>
              <summary>Connect {name} <ChevronDown aria-hidden="true" size={16} /></summary>
              <ol>{steps.map((step) => <li key={step}>{step}</li>)}</ol>
              <p>{note}</p>
            </details>
          ) : (
            <div className="connect-soon" key={app}>
              <strong>{name}</strong> <span className="connect-status soon">Coming soon</span>
              <p>{note}</p>
            </div>
          ))}
        </div>
      ) : <p className="connect-note">Paste this address into any app that supports MCP.</p>}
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
          <strong>{connection.name}</strong> <span className="connect-status">Connected</span>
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
