import type { IncomingMessage, ServerResponse } from "node:http";
import { isInternalBroadcastAuthorized } from "@/lib/internal-secret";
import type { PatientEventInput } from "@/lib/socket-events";

export const INTERNAL_BROADCAST_PATH = "/__internal/broadcast";

const ALLOWED_EVENTS = new Set([
  "reading:created",
  "reading:updated",
  "reading:deleted",
  "readings:reviewed",
  "contributor:removed",
  "contributors:changed",
  "profile:privacy",
  "profile:updated",
  "profile:deleted",
]);

function readBody(request: IncomingMessage, limit = 512_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("Payload too large"));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

export async function handleInternalBroadcast(
  request: IncomingMessage,
  response: ServerResponse,
  broadcast: (patientId: string, event: PatientEventInput) => void,
): Promise<boolean> {
  const pathname = (request.url ?? "/").split("?")[0];
  if (pathname !== INTERNAL_BROADCAST_PATH) return false;

  if (
    request.method !== "POST" ||
    !isInternalBroadcastAuthorized(request.headers, request.socket.remoteAddress)
  ) {
    response.writeHead(404).end();
    return true;
  }

  try {
    const raw = await readBody(request);
    const payload = JSON.parse(raw) as { patientId?: unknown; event?: PatientEventInput };
    if (
      typeof payload.patientId !== "string" ||
      payload.patientId.length < 10 ||
      payload.patientId.length > 64 ||
      !payload.event ||
      !ALLOWED_EVENTS.has(payload.event.type)
    ) {
      response.writeHead(400).end();
      return true;
    }
    broadcast(payload.patientId, payload.event);
    response.writeHead(204).end();
  } catch {
    response.writeHead(400).end();
  }
  return true;
}
