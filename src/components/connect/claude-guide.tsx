"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { claudeExamples } from "@/lib/connect/claude-guide";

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

export function ClaudeExamples({ tripTitle }: { tripTitle?: string }) {
  return (
    <div className="claude-examples">
      <h3>Try saying</h3>
      <ul>
        {claudeExamples(tripTitle).map((example, index) => (
          <li key={example}><span>{example}</span><CopyButton label={`Copy example ${index + 1}`} text={example} /></li>
        ))}
      </ul>
    </div>
  );
}
