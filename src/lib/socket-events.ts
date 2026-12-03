import type { ReadingDTO } from "@/types/domain";
import {
  getInternalSecret,
  INTERNAL_BROADCAST_HEADER,
} from "@/lib/internal-secret";

export type PatientSocketEvent =
  | {
      type: "reading:created";
      reading: ReadingDTO;
      originClientId: string | null;
    }
  | {
      type: "reading:updated";
      reading: ReadingDTO;
      originClientId: string | null;
    }
  | {
      type: "reading:deleted";
      readingId: string;
      reading?: ReadingDTO;
      originClientId: string | null;
    }
  | {
      type: "readings:reviewed";
      status: "approved" | "rejected";
      readingIds: string[];
    }
  | {
      type: "contributor:removed";
      userId: string;
    }
  | {
      type: "contributors:changed";
    }
  | {
      type: "profile:privacy";
      isPublic: boolean;
    }
  | {
      type: "profile:updated";
    }
  | {
      type: "profile:deleted";
    };

export type PatientRoomEvent = PatientSocketEvent & {
  patientId: string;
};

export type PatientEventInput = PatientSocketEvent;

type InternalEmitter = (patientId: string, event: PatientEventInput) => Promise<void> | void;

declare global {
  // eslint-disable-next-line no-var
  var __sukrifyEmitPatientEvent: InternalEmitter | undefined;
  // eslint-disable-next-line no-var
  var __sukrifySocketServer: unknown;
}

export async function emitPatientEvent(patientId: string, event: PatientEventInput) {
  if (globalThis.__sukrifyEmitPatientEvent) {
    try {
      await globalThis.__sukrifyEmitPatientEvent(patientId, event);
      return;
    } catch (error) {
      console.error("[socket] direct emit failed", error);
    }
  }

  const secret = getInternalSecret();
  const port = process.env.PORT ?? "3000";
  try {
    await fetch(`http://127.0.0.1:${port}/__internal/broadcast`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [INTERNAL_BROADCAST_HEADER]: secret,
      },
      body: JSON.stringify({ patientId, event }),
    });
  } catch (error) {
    console.error("[socket] internal emit failed", error);
  }
}
