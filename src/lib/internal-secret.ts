import { randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";

export const INTERNAL_BROADCAST_HEADER = "x-sukrify-internal";

const SECRET_SYMBOL = Symbol.for("sukrify.internal-secret");
const FORWARDED_HEADERS = [
  "x-forwarded-for",
  "x-forwarded-host",
  "x-real-ip",
  "cf-connecting-ip",
  "forwarded",
] as const;

type SecretStore = { [key: symbol]: string | undefined };

function readStoredSecret(): string | undefined {
  return (globalThis as unknown as SecretStore)[SECRET_SYMBOL];
}

function storeSecret(secret: string) {
  (globalThis as unknown as SecretStore)[SECRET_SYMBOL] = secret;
}

export function getInternalSecret(): string {
  const configured = process.env.SOKRA_INTERNAL_SECRET?.trim();
  if (configured) {
    storeSecret(configured);
    return configured;
  }
  const stored = readStoredSecret();
  if (stored) return stored;
  const generated = randomBytes(32).toString("hex");
  storeSecret(generated);
  process.env.SOKRA_INTERNAL_SECRET = generated;
  return generated;
}

export function hasProxyForwardingHeaders(headers: IncomingHttpHeaders): boolean {
  return FORWARDED_HEADERS.some((name) => headers[name] !== undefined);
}

export function isLoopbackAddress(address: string | null | undefined): boolean {
  return (
    address === "127.0.0.1" ||
    address === "::1" ||
    address === "::ffff:127.0.0.1"
  );
}

export function isInternalBroadcastAuthorized(
  headers: IncomingHttpHeaders,
  remoteAddress: string | null | undefined,
): boolean {
  if (hasProxyForwardingHeaders(headers)) return false;
  if (!isLoopbackAddress(remoteAddress)) return false;

  const provided = headers[INTERNAL_BROADCAST_HEADER];
  if (typeof provided !== "string" || provided.length === 0) return false;

  const expected = Buffer.from(getInternalSecret(), "utf8");
  const actual = Buffer.from(provided, "utf8");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}
