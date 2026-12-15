"use client";
import { useState, useRef, useEffect } from "react";
import { MessageCircle, ArrowUp, X, GitBranch } from "lucide-react";
import Markdown from "react-markdown";
import { PROVIDER_INFO, type OwnKeyProvider } from "@/lib/assistant/providers";
import type { Source } from "@/lib/planning/chat-research";
import { parsePaths, type Option, type PlanNode } from "@/lib/planning/plan";

export type ChatAccount = { active?: string; accounts: { client: string; email: string; connected: boolean }[] };
type Message = { role: "user" | "assistant"; content: string; sources?: Source[] };
const status: Record<string, string> = {
  failed: "ChatGPT didn’t connect. Check plan permissions and try again.",
  connected: "ChatGPT connected.",
  disconnected: "ChatGPT disconnected.",
  revoke: "Disconnected locally. Check access in ChatGPT settings to finish revoking.",
};
const usage = (
  <a href="https://chatgpt.com/settings/usage" target="_blank" rel="noreferrer">
    Manage usage ↗
  </a>
);

export function PlanningChat({
  trip,
  account,
  result,
  providers,
  current,
  save,
  busy,
}: {
  trip: string;
  account?: ChatAccount;
  result?: string;
  providers: OwnKeyProvider[];
  current?: PlanNode;
  save: (paths: Option[][]) => Promise<boolean>;
  busy: boolean;
}) {
  const panel = useRef<HTMLDialogElement>(null),
    history = useRef<HTMLDivElement>(null),
    request = useRef<AbortController | null>(null);
  const [messages, update] = useState<Message[]>([]),
    [text, write] = useState(""),
    [pending, wait] = useState(false),
    [reply, stream] = useState("");
  const [draftParent, setDraftParent] = useState<string>();
  const [drafts, preview] = useState<Option[][]>([]),
    [notice, say] = useState(result && Object.hasOwn(status, result) ? status[result] : "");
  const [provider, choose] = useState(account?.active ? "subscription" : "free"),
    [welcome, dismiss] = useState(result === "welcome" && Boolean(account?.active));
  const plan = provider === "subscription";
  const [research, setResearch] = useState(true);
  const [settings, toggle] = useState(false);
  useEffect(() => {
    if (result) {
      panel.current?.showModal();
      window.history.replaceState(null, "", window.location.pathname);
    }
    return () => request.current?.abort();
  }, [result]);
  useEffect(() => {
    if (history.current) history.current.scrollTop = history.current.scrollHeight;
  }, [messages, reply, pending, drafts]);
  function clear() {
    update([]);
    preview([]);
    say("");
    stream("");
  }
  async function send(draft = false) {
    if (pending) return;
    const content = text.trim() || (draft ? "Turn our conversation into alternative paths." : "");
    if (!content) return;
    const next: Message[] = [...messages, { role: "user", content }];
    const controller = new AbortController();
    request.current = controller;
    update(next);
    wait(true);
    stream("");
    write("");
    say("");
    preview([]);
    try {
      const response = await fetch("/api/planning/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          trip,
          parent: current?.id ?? null,
          provider,
          client: plan ? account?.active : undefined,
          draft,
          research,
          messages: next.slice(-12).map((m) => ({ role: m.role, content: m.content.slice(0, 12000) })),
        }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        say(
          response.headers.get("content-type")?.startsWith("text/plain")
            ? (await response.text()).slice(0, 240)
            : "The assistant is unavailable. Try again.",
        );
        write(content);
        update(messages);
        return;
      }
      const header = response.headers.get("X-Planning-Sources");
      const sources: Source[] = header
        ? JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(header), (c) => c.charCodeAt(0))))
        : [];
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let answer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        answer += value;
        if (!draft) stream(answer);
      }
      if (!answer.trim()) throw Error();
      if (draft) {
        const paths = parsePaths(answer);
        setDraftParent(current?.id);
        preview(paths);
        answer =
          "Drafted " +
          paths.length +
          " paths for review.\n" +
          paths.map((p) => p.map((n) => n.title).join(" → ")).join("\n");
      }
      update([...next, { role: "assistant", content: answer, sources }]);
    } catch {
      update(messages);
      write(content);
      say(
        controller.signal.aborted
          ? "Stopped."
          : draft
            ? "Couldn’t build those paths. Try fewer stops or give specific dates."
            : "The reply was interrupted. Try again.",
      );
    } finally {
      wait(false);
      stream("");
      request.current = null;
    }
  }
  function login(client?: string, label = "Continue with ChatGPT", disconnect = false) {
    return (
      <form action="/api/planning/chatgpt" method="post">
        <input type="hidden" name="trip" value={trip} />
        <input type="hidden" name="action" value={disconnect ? "disconnect" : "connect"} />
        {client && <input type="hidden" name="client" value={client} />}
        <button disabled={pending}>{label}</button>
      </form>
    );
  }
  return (
    <>
      <button onClick={() => panel.current?.showModal()}>
        <MessageCircle size={16} /> Ask AI
      </button>
      <dialog className="plan-chat" ref={panel} aria-label="Planning chat">
        <header>
          <h2>Planning chat</h2>
          <button aria-label="Close chat" onClick={() => panel.current?.close()}>
            <X size={16} />
          </button>
        </header>
        {welcome ? (
          <div className="chat-welcome">
            <h2>You’re using your ChatGPT plan</h2>
            <p>Eligible requests use your plan or credits. You can adjust limits in ChatGPT settings.</p>
            {usage} <button onClick={() => dismiss(false)}>Got it</button>
          </div>
        ) : (
          <>
            <div className="chat-controls">
              <select
                aria-label="Chat model"
                disabled={pending}
                value={provider}
                onChange={(e) => {
                  choose(e.target.value);
                  clear();
                }}
              >
                {account?.active && (
                  <option value="subscription">
                    ChatGPT plan · {account.accounts.find((a) => a.client === account.active)?.email}
                  </option>
                )}
                <option value="free">Free models</option>
                {providers.map((p) => (
                  <option value={p} key={p}>
                    {PROVIDER_INFO[p].name} · API key
                  </option>
                ))}
              </select>
              {account && !account.active && login()}
              <button onClick={() => toggle(!settings)} aria-expanded={settings}>
                Connections
              </button>
            </div>
            {settings && (
              <div className="chat-settings">
                {account ? (
                  <>
                    <small>
                      Eligible ChatGPT Plus and Pro accounts can connect on this computer. Signing in reloads
                      Planning and clears this chat.
                    </small>
                    {account.accounts.map((a) => (
                      <div key={a.client}>
                        <p>
                          {a.email} · {a.client.slice(-6)} {a.client === account.active ? "· Active" : ""}
                        </p>
                        {login(a.client, a.connected ? "Reconnect or switch" : "Continue with ChatGPT")}
                        {a.connected && login(a.client, "Disconnect", true)}
                      </div>
                    ))}
                    {account.active && login(undefined, "Add ChatGPT account")}
                  </>
                ) : (
                  <p>
                    Direct ChatGPT plan access is available in local development. On this site, use an API key,
                    free models or import a subscription chat under Research options.
                  </p>
                )}
                <a href="/account">Manage API keys ↗</a>
              </div>
            )}
            <div className="chat-history" ref={history} aria-live="polite">
              {!messages.length && (
                <>
                  <h2>Where should we go next?</h2>
                  <p>Compare routes, work through your budget or ask for a different arrival day.</p>
                  {["Compare two routes for this trip", "How could I cut one hotel night?"].map((q) => (
                    <button key={q} onClick={() => write(q)}>
                      {q}
                    </button>
                  ))}
                </>
              )}
              {messages.map((m, i) => (
                <div className={"chat-" + m.role} key={i}>
                  <small>{m.role === "user" ? "You" : "Assistant"}</small>
                  <Markdown
                    skipHtml
                    components={{
                      img: () => null,
                      a: ({ href, children }) => (
                        <a target="_blank" rel="noreferrer" href={href}>
                          {children}
                        </a>
                      ),
                    }}
                  >
                    {m.content}
                  </Markdown>
                  {!!m.sources?.length && (
                    <div className="chat-sources">
                      <small>Research</small>
                      {m.sources.map((source, j) =>
                        source.url ? (
                          <a key={j} href={source.url} target="_blank" rel="noreferrer">
                            {source.label} ↗
                          </a>
                        ) : (
                          <small key={j}>{source.label}</small>
                        ),
                      )}
                    </div>
                  )}
                </div>
              ))}
              {pending && <p>{reply || (research ? "Checking your trip and relevant sources…" : "Thinking…")}</p>}
              {drafts.length > 0 && current?.id !== draftParent && (
                <p>Return to the original branch or draft new paths for this selection.</p>
              )}
              {drafts.map((route, i) => (
                <article key={i}>
                  {route.map((n, j) => (
                    <p key={j}>
                      <b>{n.title}</b> ·{" "}
                      {[
                        n.start,
                        n.time,
                        n.end,
                        n.arrival,
                        n.location,
                        n.amount !== undefined && n.currency + " " + n.amount,
                        n.note,
                        n.checked && "Checked " + n.checked,
                      ]
                        .filter(Boolean)
                        .join(" · ")}{" "}
                      {n.source && (
                        <a href={n.source} target="_blank" rel="noreferrer">
                          Source ↗
                        </a>
                      )}
                    </p>
                  ))}
                  <button
                    disabled={busy || current?.id !== draftParent}
                    onClick={async () => {
                      if (await save([route])) {
                        preview([]);
                        panel.current?.close();
                      } else say("Couldn’t save. Check the board for changes.");
                    }}
                  >
                    Save path
                  </button>
                </article>
              ))}
              {drafts.length > 1 && (
                <button
                  disabled={busy || current?.id !== draftParent}
                  onClick={async () => {
                    if (await save(drafts)) {
                      preview([]);
                      panel.current?.close();
                    } else say("Couldn’t save. Check the board for changes.");
                  }}
                >
                  Save all alternatives
                </button>
              )}
            </div>
            <div className="chat-compose">
              {notice && <p role="alert">{notice}</p>}
              <small>
                {plan ? (
                  <>Using ChatGPT plan · {usage}</>
                ) : (
                  "Using " + (provider === "free" ? "free models" : provider + " API key")
                )}{" "}
                · {current ? "After " + current.title : "From the start"}
              </small>
              <label className="chat-research">
                <input
                  type="checkbox"
                  checked={research}
                  disabled={pending}
                  onChange={(e) => setResearch(e.target.checked)}
                />{" "}
                Search transit, places and the web
              </label>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void send();
                }}
              >
                <textarea
                  aria-label="Message"
                  rows={2}
                  maxLength={3500}
                  value={text}
                  disabled={pending}
                  onChange={(e) => write(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                  placeholder="Ask about your trip…"
                />
                <div className="p-actions">
                  <button
                    type="button"
                    disabled={pending || (!messages.length && !text.trim())}
                    onClick={() => void send(true)}
                  >
                    <GitBranch size={15} /> Draft paths
                  </button>
                  <button type="button" disabled={pending} onClick={clear}>
                    Clear
                  </button>
                  {pending ? (
                    <button type="button" onClick={() => request.current?.abort()}>
                      Stop
                    </button>
                  ) : (
                    <button className="p-primary" disabled={!text.trim()}>
                      <ArrowUp size={15} /> Send
                    </button>
                  )}
                </div>
              </form>
              <small>
                Shares itinerary details, saved options and recent chat with this provider.{" "}
                {research
                  ? "Searches may use extra model calls and send queries to Roadblind, Maps and web providers."
                  : "Using saved trip data only."}{" "}
                Chat clears on reload or model change.
              </small>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
