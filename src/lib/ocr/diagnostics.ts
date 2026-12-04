export type OcrDiagnosticStage =
  | "input"
  | "extract"
  | "opencv"
  | "seven-segment"
  | "crop"
  | "server"
  | "ai"
  | "camera"
  | "deadline";

export interface OcrDiagnosticEvent {
  id: number;
  at: number;
  stage: OcrDiagnosticStage;
  message: string;
  ms?: number;
  error?: string;
  meta?: Record<string, string | number | boolean | null>;
}

let enabled = process.env.NODE_ENV === "development";
let nextId = 0;
let events: OcrDiagnosticEvent[] = [];
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function isOcrDiagnosticsEnabled(): boolean {
  return enabled;
}

export function setOcrDiagnosticsEnabled(value: boolean): void {
  if (enabled === value) return;
  enabled = value;
  if (!enabled) events = [];
  emit();
}

export function clearOcrDiagnostics(): void {
  events = [];
  emit();
}

export function recordOcrDiagnostic(
  event: Omit<OcrDiagnosticEvent, "id" | "at">,
): void {
  if (!enabled) return;
  const entry: OcrDiagnosticEvent = { ...event, id: ++nextId, at: Date.now() };
  events = [entry, ...events].slice(0, 40);
  emit();
}

export function getOcrDiagnostics(): OcrDiagnosticEvent[] {
  return events;
}

export function subscribeOcrDiagnostics(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
