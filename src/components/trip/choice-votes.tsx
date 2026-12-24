"use client";

import { createContext, useContext } from "react";
import { ThumbsUp } from "lucide-react";
import type { ChoiceVotes } from "@/lib/votes";

type ChoiceVotesState = {
  votes: ChoiceVotes;
  viewerId?: string;
  /** Missing on the demo trip, where votes can't be saved. */
  onToggle?: (placeId: string) => void;
  /** Options that lead their group outright. */
  leaders?: Set<string>;
};

const ChoiceVotesContext = createContext<ChoiceVotesState>({ votes: {} });

export const ChoiceVotesProvider = ChoiceVotesContext.Provider;

/** A thumbs-up on a Pick one option: shows who backs it and lets the viewer add or remove their vote. */
export function ChoiceVoteButton({ placeId, placeName }: { placeId: string; placeName: string }) {
  const { votes, viewerId, onToggle, leaders } = useContext(ChoiceVotesContext);
  const leading = Boolean(leaders?.has(placeId));
  const voters = votes[placeId] ?? [];
  const mine = Boolean(viewerId && voters.some((voter) => voter.userId === viewerId));
  const names = voters.map((voter) => voter.name).join(", ");
  return (
    <button
      aria-label={`${mine ? "Remove your vote for" : "Vote for"} ${placeName}${voters.length ? `, ${voters.length} ${voters.length === 1 ? "vote" : "votes"}` : ""}`}
      aria-pressed={mine}
      className={`choice-vote${mine ? " mine" : ""}${leading ? " leading" : ""}`}
      disabled={!onToggle}
      onClick={(event) => {
        event.stopPropagation();
        onToggle?.(placeId);
      }}
      title={names ? `Votes: ${names}` : "No votes yet"}
      type="button"
    >
      <ThumbsUp size={12} aria-hidden="true" /> {voters.length || ""}
      {leading ? <span className="choice-vote-lead">Group favourite</span> : null}
    </button>
  );
}
