"use client";

import { useRef, useState } from "react";
import { clampRect, type NormalizedRect } from "@/lib/ocr/canvas";
import { cn } from "@/lib/utils";

type DragMode = "move" | "nw" | "ne" | "sw" | "se";

const MIN_SIZE = 0.16;

export function CropOverlay({
  rect,
  onChange,
  label,
  resizeLabel,
  className,
  disabled = false,
}: {
  rect: NormalizedRect;
  onChange: (rect: NormalizedRect) => void;
  label: string;
  resizeLabel: string;
  className?: string;
  disabled?: boolean;
}) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    mode: DragMode;
    pointerId: number;
    startX: number;
    startY: number;
    rect: NormalizedRect;
  } | null>(null);
  const [dragging, setDragging] = useState(false);

  function beginDrag(event: React.PointerEvent, mode: DragMode) {
    if (disabled) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    dragRef.current = {
      mode,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      rect: { ...rect },
    };
    setDragging(true);
  }

  function handleMove(event: React.PointerEvent) {
    const drag = dragRef.current;
    const overlay = overlayRef.current;
    if (!drag || !overlay || drag.pointerId !== event.pointerId) return;
    const bounds = overlay.getBoundingClientRect();
    const dx = (event.clientX - drag.startX) / bounds.width;
    const dy = (event.clientY - drag.startY) / bounds.height;
    const start = drag.rect;
    let next = { ...start };

    if (drag.mode === "move") {
      next.x = start.x + dx;
      next.y = start.y + dy;
    } else {
      if (drag.mode === "nw" || drag.mode === "sw") {
        next.x = start.x + dx;
        next.width = start.width - dx;
      }
      if (drag.mode === "ne" || drag.mode === "se") {
        next.width = start.width + dx;
      }
      if (drag.mode === "nw" || drag.mode === "ne") {
        next.y = start.y + dy;
        next.height = start.height - dy;
      }
      if (drag.mode === "sw" || drag.mode === "se") {
        next.height = start.height + dy;
      }
      if (next.width < MIN_SIZE) {
        next.width = MIN_SIZE;
        if (drag.mode === "nw" || drag.mode === "sw") {
          next.x = start.x + start.width - MIN_SIZE;
        }
      }
      if (next.height < MIN_SIZE) {
        next.height = MIN_SIZE;
        if (drag.mode === "nw" || drag.mode === "ne") {
          next.y = start.y + start.height - MIN_SIZE;
        }
      }
    }

    next = clampRect(next);
    if (next.x + next.width > 1) next.x = 1 - next.width;
    if (next.y + next.height > 1) next.y = 1 - next.height;
    onChange(next);
  }

  function endDrag(event: React.PointerEvent) {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    try {
      (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
    } catch {
      // Pointer capture may already have been released by the browser.
    }
  }

  const handles: Array<{ mode: DragMode; className: string }> = [
    { mode: "nw", className: "-start-2 -top-2 cursor-nwse-resize" },
    { mode: "ne", className: "-end-2 -top-2 cursor-nesw-resize" },
    { mode: "sw", className: "-start-2 -bottom-2 cursor-nesw-resize" },
    { mode: "se", className: "-end-2 -bottom-2 cursor-nwse-resize" },
  ];

  return (
    <div
      ref={overlayRef}
      className={cn("pointer-events-none absolute inset-0 touch-none select-none", className)}
    >
      <div
        role="group"
        aria-label={label}
        className={cn(
          "pointer-events-auto absolute cursor-move border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.46)]",
          dragging ? "border-primary" : "border-white/95",
        )}
        style={{
          left: `${rect.x * 100}%`,
          top: `${rect.y * 100}%`,
          width: `${rect.width * 100}%`,
          height: `${rect.height * 100}%`,
        }}
        onPointerDown={(event) => beginDrag(event, "move")}
        onPointerMove={handleMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute inset-y-0 left-1/3 w-px bg-white/25" />
          <div className="absolute inset-y-0 left-2/3 w-px bg-white/25" />
          <div className="absolute inset-x-0 top-1/3 h-px bg-white/25" />
          <div className="absolute inset-x-0 top-2/3 h-px bg-white/25" />
        </div>
        {handles.map((handle) => (
          <button
            key={handle.mode}
            type="button"
            aria-label={resizeLabel}
            tabIndex={-1}
            className={cn(
              "absolute h-5 w-5 rounded-full border-2 border-primary bg-white shadow-md",
              handle.className,
            )}
            onPointerDown={(event) => beginDrag(event, handle.mode)}
            onPointerMove={handleMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          />
        ))}
      </div>
    </div>
  );
}
