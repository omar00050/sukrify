import { nanoid } from "nanoid";

const KEY = "sukrify.client.id";

let cached: string | null = null;

export function getClientId(): string {
  if (typeof window === "undefined") return "server";
  if (cached) return cached;
  const existing = window.sessionStorage.getItem(KEY);
  if (existing) {
    cached = existing;
    return existing;
  }
  const id = `c_${nanoid(14)}`;
  window.sessionStorage.setItem(KEY, id);
  cached = id;
  return id;
}
