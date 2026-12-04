"use client";

import { useEffect } from "react";
import { attachFocusScroll, syncViewportCssVars } from "@/lib/viewport";

export function ViewportSync() {
  useEffect(() => {
    const root = document.documentElement;
    const viewport = window.visualViewport;
    let frame = 0;

    const update = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => syncViewportCssVars(root));
    };

    // Page-level forms (login, batch rows, settings) get the same keyboard
    // assistance as dialogs; overlays handle their own scroll container.
    const detachFocusScroll = attachFocusScroll(document, {
      skipInside: '[role="dialog"], [role="menu"], [role="listbox"]',
    });

    update();
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    viewport?.addEventListener("resize", update);
    viewport?.addEventListener("scroll", update);
    return () => {
      detachFocusScroll();
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
      viewport?.removeEventListener("resize", update);
      viewport?.removeEventListener("scroll", update);
    };
  }, []);

  return null;
}
