export const INSTALL_DISMISS_KEY = "sukrify.install.banner.dismissed";

export function isIosDevice(
  userAgent: string,
  platform: string,
  maxTouchPoints: number,
): boolean {
  const iosUserAgent = /iPad|iPhone|iPod/.test(userAgent);
  const ipadDesktopMode = platform === "MacIntel" && maxTouchPoints > 1;
  return iosUserAgent || ipadDesktopMode;
}

export function isStandaloneMode(
  displayModeStandalone: boolean,
  iosStandalone: boolean,
): boolean {
  return displayModeStandalone || iosStandalone;
}
