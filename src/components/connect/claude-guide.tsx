"use client";

import { ArrowUpRight, Check, Copy } from "lucide-react";
import { useState } from "react";
import { claudeAskUrl, claudeConnectUrl, claudeExamples } from "@/lib/connect/claude-guide";

/** Copies text. When the browser blocks it, the text beside the button stays selectable. */
export function CopyButton({ label, text }: { label?: string; text: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Nothing was copied, so the button keeps saying Copy.
    }
  }

  return (
    <button aria-label={label && !copied ? label : undefined} className="button button-small button-ink" onClick={() => void copy()} type="button">
      {copied ? <Check aria-hidden="true" size={14} /> : <Copy aria-hidden="true" size={14} />} <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
    </button>
  );
}

/** Opens Claude with Tripboard's details filled in, ready to confirm. */
export function AddToClaude({ address }: { address: string }) {
  return <a className="button button-ink" href={claudeConnectUrl(address)} rel="noreferrer" target="_blank">Add to Claude <ArrowUpRight aria-hidden="true" size={15} /></a>;
}

/** Opens a chat with the message typed in, and copies it in case Claude leaves the box empty. */
function AskClaude({ label, message }: { label: string; message: string }) {
  return (
    <a aria-label={label} className="button button-small button-ink" href={claudeAskUrl(message)} onClick={() => void navigator.clipboard?.writeText(message).catch(() => {})} rel="noreferrer" target="_blank">
      Ask <ArrowUpRight aria-hidden="true" size={14} />
    </a>
  );
}

export function ConnectAddress({ address }: { address: string }) {
  return (
    <>
      <p className="connect-label" id="connect-address-label">Tripboard&rsquo;s address for apps</p>
      <div className="connect-address">
        <code aria-labelledby="connect-address-label">{address}</code>
        <CopyButton text={address} />
      </div>
    </>
  );
}

/** `connected` means Claude can send drafts, so each message can open straight in a chat. */
export function ClaudeExamples({ connected = false, tripTitle }: { connected?: boolean; tripTitle?: string }) {
  return (
    <div className="claude-examples">
      <h3>Try saying</h3>
      <ul>
        {claudeExamples(tripTitle).map((example, index) => (
          <li key={example}><span>{example}</span>{connected ? <AskClaude label={`Ask Claude example ${index + 1}`} message={example} /> : <CopyButton label={`Copy example ${index + 1}`} text={example} />}</li>
        ))}
      </ul>
      {connected ? <p className="connect-note">Ask opens Claude with the message typed in. It’s copied too, so paste it if the box is empty.</p> : null}
    </div>
  );
}
