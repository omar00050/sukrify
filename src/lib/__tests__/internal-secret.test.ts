import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getInternalSecret,
  INTERNAL_BROADCAST_HEADER,
  isInternalBroadcastAuthorized,
  isLoopbackAddress,
} from "@/lib/internal-secret";
import { emitPatientEvent } from "@/lib/socket-events";

const SECRET_SYMBOL = Symbol.for("sukrify.internal-secret");
const originalSecret = process.env.SOKRA_INTERNAL_SECRET;
const originalPort = process.env.PORT;

function clearSecretStore() {
  delete (globalThis as unknown as { [key: symbol]: string | undefined })[SECRET_SYMBOL];
}

beforeEach(() => {
  delete process.env.SOKRA_INTERNAL_SECRET;
  delete process.env.PORT;
  delete globalThis.__sukrifyEmitPatientEvent;
  clearSecretStore();
});

afterEach(() => {
  vi.restoreAllMocks();
  delete globalThis.__sukrifyEmitPatientEvent;
  clearSecretStore();
  if (originalSecret === undefined) delete process.env.SOKRA_INTERNAL_SECRET;
  else process.env.SOKRA_INTERNAL_SECRET = originalSecret;
  if (originalPort === undefined) delete process.env.PORT;
  else process.env.PORT = originalPort;
});

describe("internal broadcast secret", () => {
  it("generates a strong in-memory secret when the env var is missing or empty", () => {
    const generated = getInternalSecret();
    expect(generated).toMatch(/^[0-9a-f]{64}$/);
    expect(getInternalSecret()).toBe(generated);
    expect(process.env.SOKRA_INTERNAL_SECRET).toBe(generated);

    process.env.SOKRA_INTERNAL_SECRET = "   ";
    clearSecretStore();
    const regenerated = getInternalSecret();
    expect(regenerated).toMatch(/^[0-9a-f]{64}$/);
    expect(regenerated).not.toBe(generated);
  });

  it("uses the configured env value when present", () => {
    process.env.SOKRA_INTERNAL_SECRET = "configured-secret";
    expect(getInternalSecret()).toBe("configured-secret");
  });

  it("rejects a missing or empty secret header", () => {
    getInternalSecret();
    expect(isInternalBroadcastAuthorized({}, "127.0.0.1")).toBe(false);
    expect(
      isInternalBroadcastAuthorized({ [INTERNAL_BROADCAST_HEADER]: "" }, "127.0.0.1"),
    ).toBe(false);
    expect(
      isInternalBroadcastAuthorized(
        { [INTERNAL_BROADCAST_HEADER]: ["a", "b"] },
        "127.0.0.1",
      ),
    ).toBe(false);
  });

  it("rejects a wrong secret of equal or different length", () => {
    const secret = getInternalSecret();
    expect(
      isInternalBroadcastAuthorized(
        { [INTERNAL_BROADCAST_HEADER]: "x".repeat(secret.length) },
        "127.0.0.1",
      ),
    ).toBe(false);
    expect(
      isInternalBroadcastAuthorized(
        { [INTERNAL_BROADCAST_HEADER]: secret.slice(1) },
        "127.0.0.1",
      ),
    ).toBe(false);
  });

  it.each([
    "x-forwarded-for",
    "x-forwarded-host",
    "x-real-ip",
    "cf-connecting-ip",
    "forwarded",
  ])("rejects the request when %s is present", (header) => {
    const secret = getInternalSecret();
    expect(
      isInternalBroadcastAuthorized(
        { [INTERNAL_BROADCAST_HEADER]: secret, [header]: "203.0.113.10" },
        "127.0.0.1",
      ),
    ).toBe(false);
  });

  it("rejects a non-loopback caller", () => {
    const secret = getInternalSecret();
    expect(
      isInternalBroadcastAuthorized(
        { [INTERNAL_BROADCAST_HEADER]: secret },
        "192.168.1.20",
      ),
    ).toBe(false);
  });

  it("accepts a valid loopback call with the exact secret", () => {
    const secret = getInternalSecret();
    for (const address of ["127.0.0.1", "::1", "::ffff:127.0.0.1"]) {
      expect(
        isInternalBroadcastAuthorized(
          { [INTERNAL_BROADCAST_HEADER]: secret },
          address,
        ),
      ).toBe(true);
      expect(isLoopbackAddress(address)).toBe(true);
    }
  });

  it("sends the shared header name and generated secret from the sender", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 204 }));
    await emitPatientEvent("patient-1234567890", { type: "profile:updated" });

    expect(INTERNAL_BROADCAST_HEADER).toBe("x-sukrify-internal");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("/__internal/broadcast");
    expect(init).toMatchObject({ method: "POST" });
    expect(init?.headers).toMatchObject({
      [INTERNAL_BROADCAST_HEADER]: getInternalSecret(),
    });
  });
});
