import { beforeEach, describe, expect, it } from "vitest";
import {
  canAddReading,
  canApproveReadings,
  canEditReading,
  isActiveContributor,
  isPubliclyVisibleReading,
  resolvePatientRole,
} from "@/lib/access";
import {
  CONTRIBUTION_CODE_ALPHABET,
  CONTRIBUTION_CODE_LENGTH,
  generateContributionCode,
  normalizeContributionCode,
} from "@/lib/contribution-code";
import {
  contributionLock,
  registerContributionFailure,
} from "@/lib/contribution-limit";
import { resetRateLimit } from "@/lib/rate-limit";

const patient = { ownerId: "owner-1" };

describe("contribution codes", () => {
  it("uses six characters from an unambiguous alphabet", () => {
    for (let sample = 0; sample < 50; sample += 1) {
      const code = generateContributionCode();
      expect(code).toHaveLength(CONTRIBUTION_CODE_LENGTH);
      for (const character of code) {
        expect(CONTRIBUTION_CODE_ALPHABET).toContain(character);
      }
    }
    for (const ambiguous of ["0", "O", "1", "I", "L"]) {
      expect(CONTRIBUTION_CODE_ALPHABET).not.toContain(ambiguous);
    }
  });

  it("normalizes case and separators and rejects invalid codes", () => {
    expect(normalizeContributionCode("abc-234")).toBe("ABC234");
    expect(normalizeContributionCode(" 7x9k2m ")).toBe("7X9K2M");
    expect(normalizeContributionCode("ABC23")).toBeNull();
    expect(normalizeContributionCode("ABCDEF")).toBe("ABCDEF");
    expect(normalizeContributionCode("ABCDE0")).toBeNull();
    expect(normalizeContributionCode("ABCDEI")).toBeNull();
  });
});

describe("patient access resolution", () => {
  it("resolves the owner regardless of contributor rows", () => {
    expect(resolvePatientRole("owner-1", patient, null)).toBe("owner");
  });

  it("resolves an active contributor", () => {
    expect(
      resolvePatientRole("user-2", patient, { userId: "user-2", removedAt: null }),
    ).toBe("contributor");
  });

  it("removed contributors lose access immediately", () => {
    const removed = { userId: "user-2", removedAt: new Date() };
    expect(resolvePatientRole("user-2", patient, removed)).toBeNull();
    expect(isActiveContributor(removed)).toBe(false);
    expect(
      canAddReading(resolvePatientRole("user-2", patient, removed), true),
    ).toBe(false);
    expect(
      canEditReading(resolvePatientRole("user-2", patient, removed), "user-2", {
        addedById: "user-2",
        externalStatus: "pending",
      }),
    ).toBe(false);
  });

  it("strangers have no role", () => {
    expect(resolvePatientRole("user-3", patient, null)).toBeNull();
  });

  it("only the owner can approve or reject", () => {
    expect(canApproveReadings("owner")).toBe(true);
    expect(canApproveReadings("contributor")).toBe(false);
    expect(canApproveReadings(null)).toBe(false);
  });

  it("contributors can add only while contributions are enabled", () => {
    expect(canAddReading("owner", false)).toBe(true);
    expect(canAddReading("contributor", true)).toBe(true);
    expect(canAddReading("contributor", false)).toBe(false);
    expect(canAddReading(null, true)).toBe(false);
  });
});

describe("reading edit permissions", () => {
  it("a contributor can edit their own pending reading", () => {
    expect(
      canEditReading("contributor", "user-2", {
        addedById: "user-2",
        externalStatus: "pending",
      }),
    ).toBe(true);
  });

  it("a contributor cannot edit after approval or rejection", () => {
    for (const status of ["approved", "rejected"]) {
      expect(
        canEditReading("contributor", "user-2", {
          addedById: "user-2",
          externalStatus: status,
        }),
      ).toBe(false);
    }
  });

  it("a contributor cannot touch another contributor's readings", () => {
    expect(
      canEditReading("contributor", "user-2", {
        addedById: "user-3",
        externalStatus: "pending",
      }),
    ).toBe(false);
  });

  it("the owner can edit any reading", () => {
    expect(
      canEditReading("owner", "owner-1", {
        addedById: "user-2",
        externalStatus: "approved",
      }),
    ).toBe(true);
  });
});

describe("public visibility", () => {
  it("shows pending readings but hides rejected ones", () => {
    expect(isPubliclyVisibleReading({ addedById: "u", externalStatus: "pending" })).toBe(true);
    expect(isPubliclyVisibleReading({ addedById: "u", externalStatus: "approved" })).toBe(true);
    expect(isPubliclyVisibleReading({ addedById: "u", externalStatus: null })).toBe(true);
    expect(isPubliclyVisibleReading({ addedById: "u", externalStatus: "rejected" })).toBe(false);
  });
});

describe("wrong-code rate limiting", () => {
  beforeEach(() => {
    resetRateLimit("contribute-user:user-a");
    resetRateLimit("contribute-user:user-b");
    resetRateLimit("contribute-ip:1.1.1.1");
    resetRateLimit("contribute-ip:2.2.2.2");
  });

  it("locks an account and IP after five failures for 15 minutes", () => {
    expect(contributionLock("user-a", "1.1.1.1").locked).toBe(false);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      registerContributionFailure("user-a", "1.1.1.1");
    }
    const locked = contributionLock("user-a", "1.1.1.1");
    expect(locked.locked).toBe(true);
    expect(locked.retryAfterSeconds).toBeGreaterThan(0);
    expect(locked.retryAfterSeconds).toBeLessThanOrEqual(15 * 60);
  });

  it("tracks accounts and IPs independently", () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      registerContributionFailure("user-a", "1.1.1.1");
    }
    expect(contributionLock("user-a", "2.2.2.2").locked).toBe(true);
    expect(contributionLock("user-b", "2.2.2.2").locked).toBe(false);
    expect(contributionLock("user-b", "1.1.1.1").locked).toBe(true);
  });
});
