"use client";

import { useEffect, useState } from "react";
import {
  getOcrDiagnostics,
  isOcrDiagnosticsEnabled,
  subscribeOcrDiagnostics,
  type OcrDiagnosticEvent,
} from "@/lib/ocr/diagnostics";

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString(undefined, {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function OcrDiagnosticsPanel() {
  const [events, setEvents] = useState<OcrDiagnosticEvent[]>(() =>
    isOcrDiagnosticsEnabled() ? getOcrDiagnostics() : [],
  );

  useEffect(() => {
    if (!isOcrDiagnosticsEnabled()) return;
    return subscribeOcrDiagnostics(() => setEvents(getOcrDiagnostics()));
  }, []);

  if (!isOcrDiagnosticsEnabled()) return null;
  const opencv = events.find((event) => event.stage === "opencv");
  const decoder = events.find((event) => event.stage === "seven-segment");

  return (
    <details className="fixed bottom-3 start-3 z-50 max-w-[min(92vw,360px)] rounded-xl border border-border/70 bg-card/95 text-[10px] shadow-lift backdrop-blur">
      <summary className="cursor-pointer select-none px-3 py-2 font-semibold text-foreground">
        OCR diagnostics
        <span className="ms-2 font-normal text-muted-foreground">
          {events.length > 0 ? `${events.length} events` : "no events"}
        </span>
      </summary>
      <div className="space-y-1 border-t border-border/60 px-3 py-2">
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground">
          <span>OpenCV: {opencv ? opencv.message : "not reported"}</span>
          <span>Decoder: {decoder ? decoder.message : "not reported"}</span>
        </div>
        {events.length === 0 ? (
          <p className="text-muted-foreground">No steps recorded yet.</p>
        ) : (
          <ul className="max-h-56 space-y-1 overflow-auto pe-1 font-mono">
            {events.map((event) => (
              <li key={event.id} className="leading-4">
                <span className="text-muted-foreground">{formatTime(event.at)}</span>{" "}
                <span className="font-semibold text-primary">{event.stage}</span>{" "}
                <span className="text-foreground">{event.message}</span>
                {event.ms != null ? (
                  <span className="text-muted-foreground"> · {Math.round(event.ms)} ms</span>
                ) : null}
                {event.error ? (
                  <span className="text-destructive"> · {event.error}</span>
                ) : null}
                {event.meta ? (
                  <span className="text-muted-foreground">
                    {" "}
                    ·{" "}
                    {Object.entries(event.meta)
                      .map(([key, value]) => `${key}=${String(value)}`)
                      .join(" ")}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
