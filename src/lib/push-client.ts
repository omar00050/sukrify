"use client";

export type PushStatus = "unsupported" | "disabled" | "denied" | "subscribed" | "available";

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) {
    bytes[index] = raw.charCodeAt(index);
  }
  return bytes.buffer as ArrayBuffer;
}

function toBytes(value: ArrayBuffer | ArrayBufferView | null | undefined): Uint8Array | null {
  if (!value) return null;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  return null;
}

export function applicationServerKeyMatches(
  existing: ArrayBuffer | ArrayBufferView | null | undefined,
  expectedBase64Url: string,
): boolean {
  const existingBytes = toBytes(existing);
  if (!existingBytes) return false;
  const expectedBytes = new Uint8Array(urlBase64ToUint8Array(expectedBase64Url));
  if (existingBytes.length !== expectedBytes.length) return false;
  for (let index = 0; index < existingBytes.length; index += 1) {
    if (existingBytes[index] !== expectedBytes[index]) return false;
  }
  return true;
}

function isSubscriptionCurrent(subscription: PushSubscription, publicKey: string): boolean {
  if (subscription.expirationTime != null && subscription.expirationTime <= Date.now()) {
    return false;
  }
  return applicationServerKeyMatches(subscription.options.applicationServerKey, publicKey);
}

export function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    window.isSecureContext === true &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

async function fetchPublicKey(): Promise<string | null> {
  try {
    const response = await fetch("/api/push/public-key", { cache: "no-store" });
    if (!response.ok) return null;
    const data = (await response.json()) as { enabled?: boolean; publicKey?: string };
    return data.enabled && data.publicKey ? data.publicKey : null;
  } catch {
    return null;
  }
}

export async function getPushStatus(): Promise<PushStatus> {
  if (!isPushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  const publicKey = await fetchPublicKey();
  if (!publicKey) return "disabled";
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  return subscription ? "subscribed" : "available";
}

async function deleteSubscriptionOnServer(endpoint: string): Promise<void> {
  try {
    await fetch("/api/push/subscribe", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ endpoint }),
    });
  } catch {
    // The server also prunes endpoints when the push service reports 404/410.
  }
}

async function discardSubscription(subscription: PushSubscription): Promise<void> {
  const endpoint = subscription.endpoint;
  try {
    await subscription.unsubscribe();
  } catch {
    // Continue with the server cleanup even if the browser call fails.
  }
  await deleteSubscriptionOnServer(endpoint);
}

async function storeSubscriptionOnServer(subscription: PushSubscription): Promise<boolean> {
  try {
    const response = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ subscription: subscription.toJSON() }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function enablePushNotifications(): Promise<PushStatus> {
  if (!isPushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  const publicKey = await fetchPublicKey();
  if (!publicKey) return "disabled";

  const permission =
    Notification.permission === "granted"
      ? "granted"
      : await Notification.requestPermission();
  if (permission !== "granted") return "denied";

  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (subscription && !isSubscriptionCurrent(subscription, publicKey)) {
    await discardSubscription(subscription);
    subscription = null;
  }
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }
  const stored = await storeSubscriptionOnServer(subscription);
  return stored ? "subscribed" : "available";
}

export async function syncPushSubscription(): Promise<void> {
  if (!isPushSupported()) return;
  if (Notification.permission !== "granted") return;
  try {
    const publicKey = await fetchPublicKey();
    if (!publicKey) return;
    let registration = await navigator.serviceWorker.getRegistration();
    if (!registration) {
      registration = await navigator.serviceWorker.ready;
    }
    const existing = await registration.pushManager.getSubscription();
    if (existing && isSubscriptionCurrent(existing, publicKey)) return;
    if (existing) await discardSubscription(existing);
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
    await storeSubscriptionOnServer(subscription);
  } catch {
    // Silent best effort: never prompt or surface errors; the next load retries.
  }
}

export async function disablePushNotifications(): Promise<void> {
  if (!isPushSupported()) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription) return;
    await deleteSubscriptionOnServer(subscription.endpoint);
    await subscription.unsubscribe();
  } catch {
    // Best effort; the server removes stale endpoints on delivery failures.
  }
}
