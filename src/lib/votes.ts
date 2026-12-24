/** Who backs each Pick one option, keyed by place id. */
export type Voter = { userId: string; name: string };
export type ChoiceVotes = Record<string, Voter[]>;

export function groupVotes(rows: { placeId: string; userId: string; name: string }[]): ChoiceVotes {
  const votes: ChoiceVotes = {};
  for (const row of rows) (votes[row.placeId] ??= []).push({ userId: row.userId, name: row.name });
  return votes;
}

/** Adds or removes one person's vote, returning a new map. */
export function toggleVoteIn(votes: ChoiceVotes, placeId: string, voter: Voter): ChoiceVotes {
  const current = votes[placeId] ?? [];
  const has = current.some((existing) => existing.userId === voter.userId);
  const next = has ? current.filter((existing) => existing.userId !== voter.userId) : [...current, voter];
  const copy = { ...votes };
  if (next.length) copy[placeId] = next;
  else delete copy[placeId];
  return copy;
}

/** The option with the most votes in a group, or null on a tie or with no votes. */
export function leadingOption(votes: ChoiceVotes, placeIds: string[]): string | null {
  let best: string | null = null;
  let bestCount = 0;
  let tied = false;
  for (const id of placeIds) {
    const count = votes[id]?.length ?? 0;
    if (count > bestCount) {
      best = id;
      bestCount = count;
      tied = false;
    } else if (count === bestCount && count > 0) {
      tied = true;
    }
  }
  return tied ? null : best;
}
