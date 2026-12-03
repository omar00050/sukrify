"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { consumeScheduledPageCacheClear } from "@/lib/client-cache";

export function ServiceWorkerManager() {
  const t = useTranslations("Pwa");
  const reloadOnControllerChange = useRef(false);
  const updateToastShown = useRef(false);

  useEffect(() => {
    void consumeScheduledPageCacheClear();
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;

    let registration: ServiceWorkerRegistration | null = null;

    function showUpdate(reg: ServiceWorkerRegistration) {
      if (updateToastShown.current) return;
      updateToastShown.current = true;
      toast(t("updateAvailable"), {
        id: "sukrify-sw-update",
        duration: Infinity,
        action: {
          label: t("refresh"),
          onClick: () => {
            reloadOnControllerChange.current = true;
            reg.waiting?.postMessage({ type: "SKIP_WAITING" });
          },
        },
      });
    }

    const onControllerChange = () => {
      if (reloadOnControllerChange.current) window.location.reload();
    };

    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    void navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((reg) => {
        registration = reg;
        if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg);
        reg.addEventListener("updatefound", () => {
          const worker = reg.installing;
          worker?.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) {
              showUpdate(reg);
            }
          });
        });
        if (navigator.serviceWorker.controller) void reg.update();
      })
      .catch(() => {
        // Service workers are an enhancement; the app still runs without one.
      });

    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      void registration;
    };
  }, [t]);

  return null;
}
