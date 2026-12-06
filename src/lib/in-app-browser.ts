/**
 * Detects embedded in-app browsers (webviews) where Google blocks OAuth with
 * `disallowed_useragent`. Pure function so it can be unit tested.
 */
const MARKERS = [
  "whatsapp",
  "fban",
  "fbav",
  "fb_iab",
  "instagram",
  "messenger",
  "tiktok",
  "musical_ly",
  "line/",
  "snapchat",
  "twitter",
  "linkedinapp",
  "micromessenger",
  "gsa/", // Google app webview also blocks Google OAuth
];

export function isInAppBrowser(userAgent: string | null | undefined): boolean {
  if (!userAgent) return false;
  const ua = userAgent.toLowerCase();
  return MARKERS.some((marker) => ua.includes(marker));
}
