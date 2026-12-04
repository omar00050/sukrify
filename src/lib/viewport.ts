export interface ViewportInput {
  layoutHeight: number;
  visualHeight: number;
  visualOffsetTop: number;
  scale: number;
}

export interface ViewportMetrics {
  visualViewportHeight: number;
  keyboardInset: number;
}

/**
 * On Android with `interactive-widget=resizes-content` the layout viewport
 * shrinks with the keyboard, so the inset stays 0. On iOS the layout viewport
 * keeps its size and only the visual viewport shrinks; the difference is the
 * keyboard overlap that fixed bottom elements must move up by.
 */
export function computeViewportMetrics({
  layoutHeight,
  visualHeight,
  visualOffsetTop,
  scale,
}: ViewportInput): ViewportMetrics {
  if (!Number.isFinite(layoutHeight) || layoutHeight <= 0) {
    return { visualViewportHeight: 0, keyboardInset: 0 };
  }
  if (scale > 1.01) {
    // Pinch-zoom shrinks the visual viewport without a keyboard. Keep the
    // layout height so zooming does not resize dialogs.
    return { visualViewportHeight: Math.round(layoutHeight), keyboardInset: 0 };
  }
  const visible = Number.isFinite(visualHeight) && visualHeight > 0 ? visualHeight : layoutHeight;
  const offset = Number.isFinite(visualOffsetTop) && visualOffsetTop > 0 ? visualOffsetTop : 0;
  const keyboardInset = Math.max(0, Math.round(layoutHeight - visible - offset));
  return {
    visualViewportHeight: Math.round(visible),
    keyboardInset,
  };
}

export const VIEWPORT_HEIGHT_VAR = "--sukrify-vvh";
export const KEYBOARD_INSET_VAR = "--sukrify-kb-inset";

export function syncViewportCssVars(root: HTMLElement): ViewportMetrics {
  const viewport = typeof window === "undefined" ? null : window.visualViewport;
  const metrics = computeViewportMetrics({
    layoutHeight: typeof window === "undefined" ? 0 : window.innerHeight,
    visualHeight: viewport?.height ?? 0,
    visualOffsetTop: viewport?.offsetTop ?? 0,
    scale: viewport?.scale ?? 1,
  });
  root.style.setProperty(VIEWPORT_HEIGHT_VAR, `${metrics.visualViewportHeight}px`);
  root.style.setProperty(KEYBOARD_INSET_VAR, `${metrics.keyboardInset}px`);
  return metrics;
}

const EDITABLE_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

export function isEditableTarget(target: EventTarget | null): target is HTMLElement {
  if (!target || !(target instanceof HTMLElement)) return false;
  return EDITABLE_TAGS.has(target.tagName) || target.isContentEditable;
}

export function scrollFieldIntoView(target: HTMLElement): void {
  if (typeof target.scrollIntoView !== "function" || !target.isConnected) return;
  target.scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" });
}

/**
 * Keeps focused mobile fields visible above the on-screen keyboard. The field
 * is centered once the keyboard starts animating and again whenever the
 * visual viewport resizes while the keyboard settles.
 */
export function attachFocusScroll(
  root: HTMLElement | Document,
  options: { skipInside?: string } = {},
): () => void {
  let timers: number[] = [];
  let detachViewport: (() => void) | null = null;

  const clearPending = () => {
    for (const timer of timers) window.clearTimeout(timer);
    timers = [];
    detachViewport?.();
    detachViewport = null;
  };

  const onFocusIn = (event: Event) => {
    if (!isEditableTarget(event.target)) return;
    const target = event.target as HTMLElement;
    if (!window.matchMedia("(pointer: coarse)").matches) return;
    if (options.skipInside && target.closest(options.skipInside)) return;
    clearPending();
    timers.push(window.setTimeout(() => scrollFieldIntoView(target), 90));
    const viewport = window.visualViewport;
    if (viewport) {
      const onViewportChange = () => scrollFieldIntoView(target);
      viewport.addEventListener("resize", onViewportChange);
      detachViewport = () => viewport.removeEventListener("resize", onViewportChange);
      timers.push(
        window.setTimeout(() => {
          detachViewport?.();
          detachViewport = null;
        }, 1200),
      );
    }
  };

  root.addEventListener("focusin", onFocusIn);
  return () => {
    root.removeEventListener("focusin", onFocusIn);
    clearPending();
  };
}
