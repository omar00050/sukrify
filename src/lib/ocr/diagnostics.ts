export type OcrDiagnosticStage =
  | "input"
  | "extract"
  | "opencv"
  | "seven-segment"
  | "crop"
  | "server"
  | "ai"
  | "camera";

export interface OcrDiagnosticEvent {
  id: number;
  at: number;
  stage: OcrDiagnosticStage;
  message: string;
  ms?: number;
  error?: string;
  meta?: Record<string, string | number | boolean | null>;
}

let nextId = 0;
let events: OcrDiagnosticEvent[] = [];
const listeners = new Set<() => void>();

export function isOcrDiagnosticsEnabled(): boolean {
  return process.env.NODE_ENV === "development";
}

export function recordOcrDiagnostic(
  event: Omit<OcrDiagnosticEvent, "id" | "at">,
): void {
  if (!isOcrDiagnosticsEnabled()) return;
  const entry: OcrDiagnosticEvent = { ...event, id: ++nextId, at: Date.now() };
  events = [entry, ...events].slice(0, 40);
  for (const listener of listeners) listener();
}

export function getOcrDiagnostics(): OcrDiagnosticEvent[] {
  return events;
}

export function subscribeOcrDiagnostics(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
