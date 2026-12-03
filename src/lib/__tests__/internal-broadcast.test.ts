import { AddressInfo } from "node:net";
import { createServer } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleInternalBroadcast } from "@/lib/internal-broadcast";
import { INTERNAL_BROADCAST_HEADER } from "@/lib/internal-secret";

const SECRET = "integration-test-secret";
const SECRET_SYMBOL = Symbol.for("sukrify.internal-secret");
const originalSecret = process.env.SOKRA_INTERNAL_SECRET;

const broadcast = vi.fn();
let server: ReturnType<typeof createServer>;
let origin: string;

beforeAll(async () => {
  process.env.SOKRA_INTERNAL_SECRET = SECRET;
  delete (globalThis as unknown as { [key: symbol]: string | undefined })[SECRET_SYMBOL];
  server = createServer((request, response) => {
    void handleInternalBroadcast(request, response, broadcast);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as AddressInfo;
  origin = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  server.closeAllConnections();
  delete (globalThis as unknown as { [key: symbol]: string | undefined })[SECRET_SYMBOL];
  if (originalSecret === undefined) delete process.env.SOKRA_INTERNAL_SECRET;
  else process.env.SOKRA_INTERNAL_SECRET = originalSecret;
});

beforeEach(() => {
  broadcast.mockClear();
});

const validBody = JSON.stringify({
  patientId: "patient-1234567890",
  event: { type: "profile:updated" },
});

describe("internal broadcast endpoint", () => {
  it("returns 404 when the secret header is missing", async () => {
    const response = await fetch(`${origin}/__internal/broadcast`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: validBody,
    });
    expect(response.status).toBe(404);
    expect(broadcast).not.toHaveBeenCalled();
  });

  it("returns 404 when the secret is wrong", async () => {
    const response = await fetch(`${origin}/__internal/broadcast`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [INTERNAL_BROADCAST_HEADER]: "wrong-secret",
      },
      body: validBody,
    });
    expect(response.status).toBe(404);
    expect(broadcast).not.toHaveBeenCalled();
  });

  it("returns 404 when a proxy forwarding header is present", async () => {
    const response = await fetch(`${origin}/__internal/broadcast`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [INTERNAL_BROADCAST_HEADER]: SECRET,
        "x-forwarded-for": "203.0.113.10",
      },
      body: validBody,
    });
    expect(response.status).toBe(404);
    expect(broadcast).not.toHaveBeenCalled();
  });

  it("returns 404 for a non-POST request", async () => {
    const response = await fetch(`${origin}/__internal/broadcast`, {
      method: "GET",
      headers: { [INTERNAL_BROADCAST_HEADER]: SECRET },
    });
    expect(response.status).toBe(404);
  });

  it("accepts a valid internal call and broadcasts the event", async () => {
    const response = await fetch(`${origin}/__internal/broadcast`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [INTERNAL_BROADCAST_HEADER]: SECRET,
      },
      body: validBody,
    });
    expect(response.status).toBe(204);
    expect(broadcast).toHaveBeenCalledTimes(1);
    expect(broadcast).toHaveBeenCalledWith("patient-1234567890", {
      type: "profile:updated",
    });
  });
});
