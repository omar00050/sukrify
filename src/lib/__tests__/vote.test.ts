import { describe, expect, it } from "vitest";
import { consensusSignature, pushVote, type LiveVote } from "@/lib/ocr/vote";

describe("live OCR voting", () => {
  it("requires three matching confident reads in the last five", () => {
    const votes: LiveVote[] = [
      { signature: "a", confidence: 80 },
      { signature: "a", confidence: 78 },
      { signature: "b", confidence: 80 },
      { signature: "a", confidence: 82 },
    ];
    expect(consensusSignature(votes)).toBe("a");
  });

  it("ignores low-confidence votes and keeps a five-frame window", () => {
    const votes = pushVote(
      pushVote(
        pushVote([], { signature: "a", confidence: 40 }),
        { signature: "a", confidence: 40 },
      ),
      { signature: "a", confidence: 40 },
    );
    expect(consensusSignature(votes)).toBeNull();
    let window: LiveVote[] = [];
    for (let index = 0; index < 8; index += 1) {
      window = pushVote(window, {
        signature: String(index),
        confidence: 90,
      });
    }
    expect(window).toHaveLength(5);
    expect(window[0]!.signature).toBe("3");
  });
});
