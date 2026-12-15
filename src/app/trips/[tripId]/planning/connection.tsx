"use client";
import { useState } from "react";
import { connect } from "./connect";
export function Connection({ id }: { id: string }) {
  const [message, say] = useState(""),
    [token, set] = useState(""),
    [busy, wait] = useState(false);
  async function change(create: boolean) {
    if (
      create &&
      !confirm(
        "Allow a client to read this trip’s planning notes, links and costs and add drafts for 30 days? Any previous token for this trip will stop working.",
      )
    )
      return;
    wait(true);
    say("");
    set("");
    try {
      set(await connect(id, create));
      say(create ? "Copy this token now. It won’t be shown again." : "Connection revoked.");
    } catch {
      say("Couldn’t update access. Try again.");
    } finally {
      wait(false);
    }
  }
  return (
    <details>
      <summary>Connect your AI via MCP</summary>
      <p>
        Use a client that supports Streamable HTTP and a bearer token. It can read this planning board and add
        drafts. Only trip members in Tripboard can confirm a path. Reload after your agent adds options.
      </p>
      <p>For other chats, choose My AI subscription under Research options.</p>
      <button disabled={busy} onClick={() => change(true)}>
        Create or replace token
      </button>{" "}
      <button disabled={busy} onClick={() => change(false)}>
        Revoke access
      </button>
      <p role="status">{message}</p>
      {token && (
        <>
          <label>
            Server URL
            <input
              readOnly
              value={window.location.origin + "/api/planning/mcp"}
              onFocus={(e) => e.target.select()}
            />
          </label>
          <label>
            Authorization header
            <input readOnly type="password" value={"Bearer " + token} onFocus={(e) => e.target.select()} />
          </label>
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(token);
                say("Token copied. Keep it private.");
              } catch {
                say("Select the authorization header to copy it manually.");
              }
            }}
          >
            Copy token
          </button>
          <small>Use this in your client’s connection settings. Never paste it into chat.</small>
        </>
      )}
    </details>
  );
}
