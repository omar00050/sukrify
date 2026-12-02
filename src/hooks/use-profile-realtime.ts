"use client";

import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import type { PatientRoomEvent } from "@/lib/socket-events";

export type RealtimeStatus = "disabled" | "connecting" | "connected" | "reconnecting";

interface RealtimeOptions {
  patientId: string;
  enabled: boolean;
  authenticated: boolean;
  onEvent: (event: PatientRoomEvent) => void;
  onReconnect: () => void;
  onJoinDenied: (error?: string) => void;
}

export function useProfileRealtime({
  patientId,
  enabled,
  authenticated,
  onEvent,
  onReconnect,
  onJoinDenied,
}: RealtimeOptions): RealtimeStatus {
  const [status, setStatus] = useState<RealtimeStatus>(enabled ? "connecting" : "disabled");
  const handlers = useRef({ onEvent, onReconnect, onJoinDenied });
  handlers.current = { onEvent, onReconnect, onJoinDenied };

  useEffect(() => {
    if (!enabled) {
      setStatus("disabled");
      return;
    }

    let disposed = false;
    let everConnected = false;
    setStatus("connecting");

    const socket = io({
      path: "/socket.io",
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 800,
      reconnectionDelayMax: 8000,
      auth: (callback) => {
        void (async () => {
          if (!authenticated) {
            callback({});
            return;
          }
          try {
            const response = await fetch("/api/socket-token", { cache: "no-store" });
            if (!response.ok) {
              callback({});
              return;
            }
            const data = (await response.json()) as { token?: string };
            callback(data.token ? { token: data.token } : {});
          } catch {
            callback({});
          }
        })();
      },
    });

    socket.on("connect", () => {
      if (disposed) return;
      socket.emit(
        "join",
        { patientId },
        (acknowledgement?: {
          ok: boolean;
          error?: string;
          isPublic?: boolean;
          isOwner?: boolean;
        }) => {
          if (disposed) return;
          if (!acknowledgement?.ok) {
            handlers.current.onJoinDenied(acknowledgement?.error);
            setStatus("reconnecting");
            return;
          }
          setStatus("connected");
          if (everConnected) {
            handlers.current.onReconnect();
          }
          everConnected = true;
        },
      );
    });

    socket.on("disconnect", () => {
      if (!disposed) setStatus("reconnecting");
    });

    socket.on("connect_error", () => {
      if (!disposed) setStatus("reconnecting");
    });

    socket.on("profile:event", (event: PatientRoomEvent) => {
      if (!disposed && event.patientId === patientId) {
        handlers.current.onEvent(event);
      }
    });

    return () => {
      disposed = true;
      socket.disconnect();
    };
  }, [patientId, enabled, authenticated]);

  return status;
}
