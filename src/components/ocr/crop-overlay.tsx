"use client";

import { useEffect, useRef, useState } from "react";
import {
  clampPoint,
  clamp01,
  mirrorNormalizedRect,
  mirrorQuadX,
  mirrorPointX,
  sourcePointToDisplayPoint,
  type Point,
  type Quad,
} from "@/lib/ocr/geometry";
import { clampRect, type NormalizedRect } from "@/lib/ocr/canvas";
import { cn } from "@/lib/utils";

type DragMode = "move" | "nw" | "ne" | "sw" | "se";
type RectDrag = {
  kind: "rect";
  mode: DragMode;
  pointerId: number;
  startX: number;
  startY: number;
  startDisplayRect: NormalizedRect;
};
type QuadDrag = {
  kind: "quad";
  corner: number;
  pointerId: number;
};
type DragState = RectDrag | QuadDrag;

const MIN_SIZE = 0.16;

function pointStyle(point: Point, mirrored: boolean) {
  const display = sourcePointToDisplayPoint(point, mirrored);
  return { left: `${clamp01(display.x) * 100}%`, top: `${clamp01(display.y) * 100}%` };
}

export function CropOverlay({
  rect,
  onChange,
  quad,
  onQuadChange,
  mirrored = false,
  tone = "locked",
  label,
  resizeLabel,
  moveLabel,
  className,
  smooth = false,
  disabled = false,
}: {
  rect: NormalizedRect;
  onChange: (rect: NormalizedRect) => void;
  quad?: Quad | null;
  onQuadChange?: (quad: Quad) => void;
  mirrored?: boolean;
  tone?: "locked" | "searching";
  label: string;
  resizeLabel: string;
  moveLabel?: string;
  className?: string;
  smooth?: boolean;
  disabled?: boolean;
}) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const [dragging, setDragging] = useState(false);
  const [animatedQuad, setAnimatedQuad] = useState<Quad | null>(quad ?? null);
  const smoothTargetRef = useRef<Quad | null>(quad ?? null);

  useEffect(() => {
    smoothTargetRef.current = quad ?? null;
    if (!smooth) setAnimatedQuad(quad ?? null);
  }, [quad, smooth]);

  useEffect(() => {
    if (!smooth) return;
    let frame = 0;
    const tick = () => {
      const target = smoothTargetRef.current;
      setAnimatedQuad((current) => {
        if (!target) return target;
        if (!current) return target;
        let moved = false;
        const step = (index: 0 | 1 | 2 | 3) => {
          const point = current[index];
          const targetPoint = target[index];
          const dx = targetPoint.x - point.x;
          const dy = targetPoint.y - point.y;
          if (Math.abs(dx) < 0.0008 && Math.abs(dy) < 0.0008) return point;
          moved = true;
          return { x: point.x + dx * 0.3, y: point.y + dy * 0.3 };
        };
        const next: Quad = [step(0), step(1), step(2), step(3)];
        return moved ? next : current;
      });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [smooth]);

  const usingQuad = Boolean(quad && onQuadChange);
  const displayRect = mirrored ? mirrorNormalizedRect(rect) : rect;
  const sourceQuad = smooth ? (animatedQuad ?? quad) : quad;
  const displayQuad = sourceQuad ? (mirrored ? mirrorQuadX(sourceQuad) : sourceQuad) : null;

  function bounds() {
    return overlayRef.current?.getBoundingClientRect() ?? null;
  }

  function beginRectDrag(event: React.PointerEvent, mode: DragMode) {
    if (disabled) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    dragRef.current = {
      kind: "rect",
      mode,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startDisplayRect: displayRect,
    };
    setDragging(true);
  }

  function beginQuadDrag(event: React.PointerEvent, corner: number) {
    if (disabled || !quad) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    dragRef.current = { kind: "quad", corner, pointerId: event.pointerId };
    setDragging(true);
  }

  function handleMove(event: React.PointerEvent) {
    const drag = dragRef.current;
    const box = bounds();
    if (!drag || !box || drag.pointerId !== event.pointerId) return;

    if (drag.kind === "quad") {
      if (!quad || !onQuadChange) return;
      const displayPoint = {
        x: (event.clientX - box.left) / box.width,
        y: (event.clientY - box.top) / box.height,
      };
      const sourcePoint = clampPoint(
        mirrored ? mirrorPointX(displayPoint) : displayPoint,
      );
      const next = [...quad] as Quad;
      next[drag.corner] = sourcePoint;
      onQuadChange(next);
      return;
    }

    const dx = (event.clientX - drag.startX) / box.width;
    const dy = (event.clientY - drag.startY) / box.height;
    const start = drag.startDisplayRect;
    const next = { ...start };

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

    const clampedDisplay = clampRect(next);
    if (clampedDisplay.x + clampedDisplay.width > 1) {
      clampedDisplay.x = 1 - clampedDisplay.width;
    }
    if (clampedDisplay.y + clampedDisplay.height > 1) {
      clampedDisplay.y = 1 - clampedDisplay.height;
    }
    const source = mirrored ? mirrorNormalizedRect(clampedDisplay) : clampedDisplay;
    onChange(clampRect(source));
  }

  function endDrag(event: React.PointerEvent) {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    try {
      (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
    } catch {
      // Pointer capture may already be released by the browser.
    }
  }

  const handles: Array<{ mode: DragMode; className: string }> = [
    { mode: "nw", className: "left-0 top-0 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize" },
    { mode: "ne", className: "right-0 top-0 translate-x-1/2 -translate-y-1/2 cursor-nesw-resize" },
    { mode: "sw", className: "bottom-0 left-0 -translate-x-1/2 translate-y-1/2 cursor-nesw-resize" },
    { mode: "se", className: "bottom-0 right-0 translate-x-1/2 translate-y-1/2 cursor-nwse-resize" },
  ];

  return (
    <div
      ref={overlayRef}
      dir="ltr"
      className={cn("pointer-events-none absolute inset-0 touch-none select-none", className)}
    >
      {usingQuad && quad && displayQuad ? (
        <>
          <svg
            className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <polygon
              points={displayQuad!.map((point) => `${point.x * 100},${point.y * 100}`).join(" ")}
              fill={tone === "locked" ? "rgba(22,163,74,0.09)" : "rgba(217,119,6,0.09)"}
              stroke={tone === "locked" ? "var(--status-in-range)" : "var(--status-high)"}
              strokeWidth="2"
              strokeDasharray={tone === "locked" ? undefined : "6 4"}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {quad.map((point, index) => {
            const style = pointStyle(point, mirrored);
            return (
              <button
                key={index}
                type="button"
                aria-label={resizeLabel}
                tabIndex={-1}
                className={cn(
                  "pointer-events-auto absolute h-8 w-8 -translate-x-1/2 -translate-y-1/2 touch-none rounded-full border-2 bg-white/95 shadow-md transition-transform sm:h-6 sm:w-6",
                  tone === "locked"
                    ? "border-[var(--status-in-range)]"
                    : "border-[var(--status-high)]",
                  dragging ? "scale-110" : "",
                )}
                style={style}
                onPointerDown={(event) => beginQuadDrag(event, index)}
                onPointerMove={handleMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
              />
            );
          })}
        </>
      ) : (
        <div
          role="group"
          aria-label={label}
          aria-description={moveLabel}
          className={cn(
            "pointer-events-auto absolute cursor-move border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.46)]",
            dragging ? "border-primary" : "border-white/95",
          )}
          style={{
            left: `${displayRect.x * 100}%`,
            top: `${displayRect.y * 100}%`,
            width: `${displayRect.width * 100}%`,
            height: `${displayRect.height * 100}%`,
          }}
          onPointerDown={(event) => beginRectDrag(event, "move")}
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
                "absolute h-8 w-8 touch-none rounded-full border-2 border-primary bg-white shadow-md sm:h-6 sm:w-6",
                handle.className,
              )}
              onPointerDown={(event) => beginRectDrag(event, handle.mode)}
              onPointerMove={handleMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            />
          ))}
        </div>
      )}
    </div>
  );
}
