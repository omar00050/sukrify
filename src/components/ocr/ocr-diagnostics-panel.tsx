"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { Bug, Trash2, X } from "lucide-react";
import {
  clearOcrDiagnostics,
  getOcrDiagnostics,
  isOcrDiagnosticsEnabled,
  setOcrDiagnosticsEnabled,
  subscribeOcrDiagnostics,
  type OcrDiagnosticEvent,
} from "@/lib/ocr/diagnostics";

const STORAGE_KEY = "sukrify.ocr-diagnostics";

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString(undefined, {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function OcrDiagnosticsPanel() {
  const { data: session } = useSession();
  const dev = process.env.NODE_ENV === "development";
  const isAdmin = Boolean(session?.user?.isAdmin);
  const [recording, setRecording] = useState(() => isOcrDiagnosticsEnabled());
  const [open, setOpen] = useState(dev);
  const [events, setEvents] = useState<OcrDiagnosticEvent[]>(() => getOcrDiagnostics());

  useEffect(() => {
    return subscribeOcrDiagnostics(() => setEvents(getOcrDiagnostics()));
  }, []);

  useEffect(() => {
    if (dev || !isAdmin) return;
    try {
      if (window.localStorage.getItem(STORAGE_KEY) === "1") {
        setOcrDiagnosticsEnabled(true);
        setRecording(true);
        setOpen(true);
      }
    } catch {
      // Storage can be unavailable (private mode); the toggle still works for this visit.
    }
  }, [dev, isAdmin]);

  if (!dev && !isAdmin) return null;

  function toggle() {
    if (dev) {
      setOpen((value) => !value);
      return;
    }
    if (open && recording) {
      setOcrDiagnosticsEnabled(false);
      setRecording(false);
      setOpen(false);
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore
      }
    } else {
      setOcrDiagnosticsEnabled(true);
      setRecording(true);
      setOpen(true);
      try {
        window.localStorage.setItem(STORAGE_KEY, "1");
      } catch {
        // ignore
      }
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={toggle}
        className="fixed bottom-3 start-3 z-50 inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card/95 px-3 py-1.5 text-[10px] font-semibold text-foreground shadow-lift backdrop-blur"
      >
        <Bug className="h-3.5 w-3.5" />
        OCR diagnostics
        {events.length > 0 ? (
          <span className="rounded-full bg-primary-soft px-1.5 text-primary">{events.length}</span>
        ) : null}
      </button>
    );
  }

  const opencv = events.find((event) => event.stage === "opencv");
  const decoder = events.find((event) => event.stage === "seven-segment");

  return (
    <section className="fixed bottom-3 start-3 z-50 w-[min(92vw,380px)] rounded-xl border border-border/70 bg-card/95 text-[10px] shadow-lift backdrop-blur">
      <header className="flex items-center gap-2 border-b border-border/60 px-3 py-2">
        <Bug className="h-3.5 w-3.5 text-primary" />
        <span className="font-semibold text-foreground">OCR diagnostics</span>
        <span className="text-muted-foreground">
          {events.length > 0 ? `${events.length} events` : "no events"}
        </span>
        <div className="ms-auto flex items-center gap-0.5">
          <button
            type="button"
            onClick={clearOcrDiagnostics}
            aria-label="Clear diagnostics"
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <Trash2 className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={toggle}
            aria-label="Hide diagnostics"
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </header>
      <div className="space-y-1 px-3 py-2">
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
    </section>
  );
}
