// No 0/O/1/I/L: codes are read from screens and printed QR fallbacks.
export const CONTRIBUTION_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const CONTRIBUTION_CODE_LENGTH = 6;

export function generateContributionCode(random: () => number = Math.random): string {
  let code = "";
  for (let index = 0; index < CONTRIBUTION_CODE_LENGTH; index += 1) {
    const position = Math.floor(random() * CONTRIBUTION_CODE_ALPHABET.length);
    code += CONTRIBUTION_CODE_ALPHABET[Math.min(position, CONTRIBUTION_CODE_ALPHABET.length - 1)];
  }
  return code;
}

export function normalizeContributionCode(input: string): string | null {
  const normalized = input
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .trim();
  if (normalized.length !== CONTRIBUTION_CODE_LENGTH) return null;
  for (const character of normalized) {
    if (!CONTRIBUTION_CODE_ALPHABET.includes(character)) return null;
  }
  return normalized;
}
