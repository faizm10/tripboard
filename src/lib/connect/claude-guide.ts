/** What people need to use Tripboard from Claude, shared by the trip page, the account page and the homepage. */
export const CLAUDE_CHAT_URL = "https://claude.ai/new";

/**
 * Opens Claude's Add custom connector form with Tripboard's name and address filled in. The person still
 * confirms it there. Documented at claude.com/docs/connectors/building/directory-vs-custom.
 */
export function claudeConnectUrl(address: string) {
  const url = new URL("https://claude.ai/customize/connectors");
  url.searchParams.set("modal", "add-custom-connector");
  url.searchParams.set("connectorName", "Tripboard");
  url.searchParams.set("connectorUrl", address);
  return url.toString();
}

/**
 * Opens a new chat with the message typed in but not sent. Claude documents `q` for its desktop app and
 * not for the website, so anything using this should copy the message too.
 */
export function claudeAskUrl(message: string) {
  return `${CLAUDE_CHAT_URL}?q=${encodeURIComponent(message)}`;
}

/** Checked against Claude's docs on custom connectors on 2027-01-01. */
export const CLAUDE_STEPS = [
  "Choose Add to Claude. Tripboard’s name and address are already filled in.",
  "Check them, keep the sign-in settings Claude picked, and choose Add.",
  "If Claude shows Connect, choose it. Sign in to Tripboard and tap Allow.",
  "In a chat, press +, choose Connectors and switch Tripboard on.",
];

export const CLAUDE_PLANS_NOTE = "Works on every Claude plan. The free plan has room for one custom connector. On a Team or Enterprise plan, an owner adds it first.";

/**
 * Things to say to Claude. Connected apps can only draft new places, day notes, agenda text and costs,
 * so every example has to be one of those. None of them needs the trip to have dates.
 */
export function claudeExamples(tripTitle?: string) {
  const trip = tripTitle?.trim() ? `my “${tripTitle.trim()}” trip` : "my next trip";
  return [
    `Read ${trip} on Tripboard, find three good places for dinner, and send them as a draft.`,
    `Write a packing list for ${trip} and draft it for the Tripboard agenda.`,
    `Draft these costs for ${trip} on Tripboard: [paste them here]`,
  ];
}

export type ClaudeConnection = {
  /** Null when connecting is switched off or not set up on this server. */
  address: string | null;
  status: "none" | "read-only" | "ready";
};
