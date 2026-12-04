const KEY = "sukrify.ocr.autoDetect";

export function loadAutoDetectPreference(fallback = true): boolean {
  try {
    const value = window.localStorage.getItem(KEY);
    if (value === "1") return true;
    if (value === "0") return false;
  } catch {
    // Private mode or storage disabled: keep the default.
  }
  return fallback;
}

export function saveAutoDetectPreference(value: boolean): void {
  try {
    window.localStorage.setItem(KEY, value ? "1" : "0");
  } catch {
    // Remembering the choice is best-effort.
  }
}
