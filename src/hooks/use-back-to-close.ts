"use client";

import { useEffect, useRef } from "react";
import {
  registerBackGuard,
  registerBackOverlay,
  unregisterBackEntry,
} from "@/lib/overlay-history";

/**
 * Wires a mounted overlay (dialog, sheet, menu) into the shared Back-button
 * handler. Pass the actual portal node (a callback-ref state value, not a
 * plain ref: portal contents mount only while the overlay is open).
 * `requestClose` must run the same close path as the X button.
 */
export function useBackToClose(
  node: HTMLElement | null,
  requestClose: () => void,
  enabled = true,
): void {
  const closeRef = useRef(requestClose);
  closeRef.current = requestClose;

  useEffect(() => {
    if (!enabled || !node) return;
    const entry = registerBackOverlay(() => closeRef.current(), node);
    const observer =
      typeof MutationObserver === "undefined"
        ? null
        : new MutationObserver(() => {
            if (node.getAttribute("data-state") === "closed") {
              unregisterBackEntry(entry);
            }
          });
    observer?.observe(node, { attributes: true, attributeFilter: ["data-state"] });
    return () => {
      observer?.disconnect();
      unregisterBackEntry(entry);
    };
  }, [node, enabled]);
}

/**
 * Page-level equivalent for state that would be lost by navigating away
 * (for example unsaved batch drafts). `onBack` should open the same discard
 * confirmation the page's own close/back action shows.
 */
export function useBackGuard(active: boolean, onBack: () => void): void {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    if (!active) return;
    const entry = registerBackGuard(() => onBackRef.current());
    return () => unregisterBackEntry(entry);
  }, [active]);
}
