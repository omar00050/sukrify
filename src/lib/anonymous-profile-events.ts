/**
 * Sends one anonymous event when a local-mode profile is created on a device:
 * a random device-generated id and the creation time. Nothing else is sent.
 */
export function recordAnonymousLocalProfileCreated(): void {
  if (typeof window === "undefined") return;
  try {
    const id =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID().replace(/-/g, "")
        : Array.from({ length: 32 }, () =>
            Math.floor(Math.random() * 36).toString(36),
          ).join("");
    void fetch("/api/anonymous-profile", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, createdAt: new Date().toISOString() }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Statistics must never interfere with local profile creation.
  }
}
