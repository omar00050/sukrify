import "dotenv/config";
import { getEnv } from "./src/lib/env";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import next from "next";
import { Server as SocketIOServer } from "socket.io";
import { PrismaClient } from "@prisma/client";
import { verifySocketToken } from "./src/lib/socket-auth";
import type { PatientEventInput } from "./src/lib/socket-events";

process.env.SOKRA_INTERNAL_SECRET ||= randomBytes(32).toString("hex");

const env = getEnv();
const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.HOSTNAME || "0.0.0.0";
const port = env.PORT;
const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();
const prisma = new PrismaClient();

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

function isLoopback(request: IncomingMessage) {
  const address = request.socket.remoteAddress;
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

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

async function main() {
  await app.prepare();

  let visitCleanupTimer: NodeJS.Timeout | null = null;

  async function pruneOldVisits() {
    const cutoff = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
    try {
      const result = await prisma.visit.deleteMany({ where: { createdAt: { lt: cutoff } } });
      if (result.count > 0) {
        console.log(`[analytics] Removed ${result.count} visit records older than 12 months.`);
      }
    } catch (error) {
      console.error("[analytics] Visit cleanup failed", error);
    }
  }

  let io: SocketIOServer;

  function broadcast(patientId: string, event: PatientEventInput) {
    const room = `patient:${patientId}`;
    io.to(room).emit("profile:event", { patientId, ...event });

    if (event.type === "profile:privacy" && !event.isPublic) {
      const socketIds = io.sockets.adapter.rooms.get(room);
      if (!socketIds) return;
      for (const socketId of socketIds) {
        const socket = io.sockets.sockets.get(socketId);
        if (socket && socket.data.isOwner !== true && socket.data.isContributor !== true) {
          setTimeout(() => socket.disconnect(true), 150);
        }
      }
    }

    if (event.type === "contributor:removed") {
      const socketIds = io.sockets.adapter.rooms.get(room);
      if (!socketIds) return;
      for (const socketId of socketIds) {
        const socket = io.sockets.sockets.get(socketId);
        if (socket && socket.data.userId === event.userId) {
          setTimeout(() => socket.disconnect(true), 150);
        }
      }
    }

    if (event.type === "profile:deleted") {
      io.in(room).disconnectSockets(true);
    }
  }

  globalThis.__sukrifyEmitPatientEvent = async (patientId, event) => {
    broadcast(patientId, event);
  };

  const httpServer = createServer(async (request: IncomingMessage, response: ServerResponse) => {
    const forwardedHost = request.headers["x-forwarded-host"];
    const candidateHosts = [
      forwardedHost,
      request.headers.host,
    ]
      .flatMap((value) => (Array.isArray(value) ? value : [value]))
      .filter((value): value is string => Boolean(value))
      .flatMap((value) => value.split(","))
      .map((value) => value.trim().split(":")[0]!.toLowerCase());
    if (candidateHosts.includes("sokra.farghaly.dev")) {
      const target = new URL(request.url ?? "/", env.NEXT_PUBLIC_APP_URL);
      response.writeHead(301, { Location: target.toString() });
      response.end();
      return;
    }

    if (request.url === "/__internal/broadcast" && request.method === "POST") {
      const providedSecret = request.headers["x-sukrify-internal"];
      if (!isLoopback(request) || providedSecret !== process.env.SOKRA_INTERNAL_SECRET) {
        response.writeHead(403).end();
        return;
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
          return;
        }
        broadcast(payload.patientId, payload.event);
        response.writeHead(204).end();
      } catch {
        response.writeHead(400).end();
      }
      return;
    }
    await handle(request, response);
  });

  io = new SocketIOServer(httpServer, {
    path: "/socket.io",
    serveClient: false,
    pingInterval: 25_000,
    pingTimeout: 20_000,
    connectionStateRecovery: {
      maxDisconnectionDuration: 2 * 60_000,
      skipMiddlewares: false,
    },
  });

  globalThis.__sukrifySocketServer = io;

  io.use(async (socket, next) => {
    const token =
      typeof socket.handshake.auth?.token === "string" ? socket.handshake.auth.token : undefined;
    const userId = await verifySocketToken(token);
    socket.data.userId = userId ?? null;
    next();
  });

  io.on("connection", (socket) => {
    const joinAttempts: number[] = [];

    socket.on(
      "join",
      async (
        payload: { patientId?: string },
        acknowledge?: (value: {
          ok: boolean;
          error?: string;
          isPublic?: boolean;
          isOwner?: boolean;
          isContributor?: boolean;
        }) => void,
      ) => {
          const now = Date.now();
          joinAttempts.push(now);
          while (joinAttempts.length > 20) joinAttempts.shift();
          if (joinAttempts.filter((time) => now - time < 60_000).length > 20) {
            acknowledge?.({ ok: false, error: "rate_limited" });
            return;
          }
          const patientId = payload?.patientId;
          if (!patientId || patientId.length < 10 || patientId.length > 64) {
            acknowledge?.({ ok: false, error: "invalid_patient" });
            return;
          }
          const patient = await prisma.patient.findUnique({
            where: { id: patientId },
            select: { id: true, isPublic: true, ownerId: true },
          });
          if (!patient) {
            acknowledge?.({ ok: false, error: "not_found" });
            return;
          }
          const isOwner = socket.data.userId === patient.ownerId;
          let isContributor = false;
          if (!isOwner && typeof socket.data.userId === "string") {
            const contributor = await prisma.patientContributor.findUnique({
              where: {
                patientId_userId: { patientId, userId: socket.data.userId },
              },
              select: { removedAt: true },
            });
            isContributor = Boolean(contributor && !contributor.removedAt);
          }
          if (!patient.isPublic && !isOwner && !isContributor) {
            acknowledge?.({ ok: false, error: "forbidden" });
            return;
          }
          for (const room of socket.rooms) {
            if (room !== socket.id) socket.leave(room);
          }
          socket.join(`patient:${patientId}`);
          socket.data.patientId = patientId;
          socket.data.isOwner = isOwner;
          socket.data.isContributor = isContributor;
          acknowledge?.({ ok: true, isPublic: patient.isPublic, isOwner, isContributor });
      },
    );

    socket.on("leave", (payload: { patientId?: string }) => {
      if (payload?.patientId) socket.leave(`patient:${payload.patientId}`);
    });
  });

  httpServer.listen(port, hostname, () => {
    console.log(`Sukrify is listening on http://${hostname}:${port} (${dev ? "development" : "production"})`);
  });

  void pruneOldVisits();
  visitCleanupTimer = setInterval(() => void pruneOldVisits(), 24 * 60 * 60 * 1000);
  visitCleanupTimer.unref();

  const shutdown = async (signal: string) => {
    console.log(`Received ${signal}, shutting down...`);
    if (visitCleanupTimer) clearInterval(visitCleanupTimer);
    io.close();
    httpServer.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
