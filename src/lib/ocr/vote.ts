export interface LiveVote {
  signature: string;
  confidence: number;
}

export function pushVote(votes: LiveVote[], vote: LiveVote, max = 5): LiveVote[] {
  return [...votes, vote].slice(-max);
}

export function consensusSignature(
  votes: LiveVote[],
  minimum = 3,
  minimumConfidence = 55,
): string | null {
  const counts = new Map<string, number>();
  for (const vote of votes) {
    if (vote.confidence < minimumConfidence) continue;
    counts.set(vote.signature, (counts.get(vote.signature) ?? 0) + 1);
  }
  for (const [signature, count] of counts) {
    if (count >= minimum) return signature;
  }
  return null;
}
