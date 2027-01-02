/** What people need to use Tripboard from Claude, shared by the trip page, the account page and the homepage. */
export const CLAUDE_CONNECTORS_URL = "https://claude.ai/customize/connectors";
export const CLAUDE_CHAT_URL = "https://claude.ai/new";

/** Checked against Claude's help page on custom connectors on 2027-01-01. */
export const CLAUDE_STEPS = [
  "On claude.ai, open Connectors. Choose Add, then Add custom connector.",
  "Paste Tripboard’s address and choose Continue. For the sign-in method, pick OAuth with Automatic registration, then Add.",
  "Connect it, sign in to Tripboard and tap Allow.",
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
