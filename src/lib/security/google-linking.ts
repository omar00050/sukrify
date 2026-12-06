export type GoogleLinkDecision = "link_verified" | "takeover_unverified" | "create";

/**
 * Linking rules for Google sign-in:
 * - matches a verified account      -> link the Google identity to it
 * - matches an unverified account   -> Google proves ownership: takeover
 * - no account                      -> create a new verified account
 */
export function decideGoogleLink(
  existing: { emailVerified: Date | string | null } | null,
): GoogleLinkDecision {
  if (!existing) return "create";
  return existing.emailVerified ? "link_verified" : "takeover_unverified";
}
