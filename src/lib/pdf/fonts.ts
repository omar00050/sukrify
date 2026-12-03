import { Font } from "@react-pdf/renderer";

let registered: Promise<void> | null = null;

export function ensurePdfFonts(): Promise<void> {
  if (!registered) {
    registered = (async () => {
      const base = typeof window !== "undefined" ? window.location.origin : "";
      Font.register({
        family: "SukrifyArabic",
        fonts: [
          {
            src: `${base}/fonts/IBMPlexSansArabic-Regular.ttf`,
            fontWeight: 400,
          },
          {
            src: `${base}/fonts/IBMPlexSansArabic-Medium.ttf`,
            fontWeight: 500,
          },
          {
            src: `${base}/fonts/IBMPlexSansArabic-SemiBold.ttf`,
            fontWeight: 600,
          },
          {
            src: `${base}/fonts/IBMPlexSansArabic-Bold.ttf`,
            fontWeight: 700,
          },
        ],
      });
      Font.registerHyphenationCallback((word) => [word]);
    })();
  }
  return registered;
}
