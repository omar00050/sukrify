"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useTranslations } from "next-intl";
import { CloudOff, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  DUPLICATES_EVENT,
  OUTBOX_ERROR_EVENT,
  QUEUED_EVENT,
  SYNC_NOW_EVENT,
  getOfflineAccountId,
  outboxSummary,
  setOfflineAccountId,
  subscribeOutbox,
} from "@/lib/offline/outbox";
import { requestSyncNow, retryOutbox, setSyncAccount, syncNow } from "@/lib/offline/sync";

export function OfflineSupport() {
  const { data: session, status } = useSession();
  const userId = status === "authenticated" ? (session?.user?.id ?? null) : null;
  const t = useTranslations("Offline");
  const tErrors = useTranslations("Errors");
  const [online, setOnline] = useState(true);
  const [summary, setSummary] = useState({ pending: 0, needsReview: 0 });
  const [retrying, setRetrying] = useState(false);

  // Set before sibling pages render their data effects so the cache and the
  // outbox are always keyed by the signed-in account.
  if (typeof window !== "undefined") setOfflineAccountId(userId);

  useEffect(() => {
    const syncOnlineState = () => setOnline(window.navigator.onLine);
    syncOnlineState();
    window.addEventListener("online", syncOnlineState);
    window.addEventListener("offline", syncOnlineState);
    return () => {
      window.removeEventListener("online", syncOnlineState);
      window.removeEventListener("offline", syncOnlineState);
    };
  }, []);

  useEffect(() => {
    setOfflineAccountId(userId);
    setSyncAccount(userId);
    if (!userId) return;
    void syncNow(userId);
    const run = () => {
      void syncNow(userId);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") run();
    };
    window.addEventListener("online", run);
    window.addEventListener("focus", run);
    document.addEventListener("visibilitychange", onVisibility);
    const interval = window.setInterval(run, 30_000);
    const unsubscribe = subscribeOutbox((changed) => {
      if (changed === userId) run();
    });
    const onSyncNow = () => requestSyncNow();
    window.addEventListener(SYNC_NOW_EVENT, onSyncNow);
    const onServiceWorkerMessage = (event: MessageEvent) => {
      if (event.data?.type === "SYNC_OUTBOX") run();
    };
    navigator.serviceWorker?.addEventListener("message", onServiceWorkerMessage);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("online", run);
      window.removeEventListener("focus", run);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener(SYNC_NOW_EVENT, onSyncNow);
      navigator.serviceWorker?.removeEventListener("message", onServiceWorkerMessage);
      unsubscribe();
    };
  }, [userId]);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      const account = getOfflineAccountId() ?? userId;
      if (!account) {
        if (active) setSummary({ pending: 0, needsReview: 0 });
        return;
      }
      const next = await outboxSummary(account).catch(() => ({ pending: 0, needsReview: 0 }));
      if (active) setSummary(next);
    };
    void refresh();
    const unsubscribe = subscribeOutbox(() => void refresh());
    const interval = window.setInterval(() => void refresh(), 5_000);
    return () => {
      active = false;
      unsubscribe();
      window.clearInterval(interval);
    };
  }, [userId]);

  useEffect(() => {
    let queuedAt = 0;
    const onQueued = () => {
      const now = Date.now();
      if (now - queuedAt < 1_500) return;
      queuedAt = now;
      toast.info(t("savedLocally"));
    };
    const onDuplicates = (event: Event) => {
      const count = (event as CustomEvent<{ count?: number }>).detail?.count ?? 1;
      toast.warning(t("duplicatesFound", { count }));
    };
    const onError = (event: Event) => {
      const code = (event as CustomEvent<{ code?: string }>).detail?.code;
      const reason =
        code === "invalid_insulin_type"
          ? tErrors("invalidInsulin")
          : code === "conflict"
            ? tErrors("conflict")
            : tErrors("generic");
      toast.error(t("syncError", { reason }));
    };
    window.addEventListener(QUEUED_EVENT, onQueued);
    window.addEventListener(DUPLICATES_EVENT, onDuplicates);
    window.addEventListener(OUTBOX_ERROR_EVENT, onError);
    return () => {
      window.removeEventListener(QUEUED_EVENT, onQueued);
      window.removeEventListener(DUPLICATES_EVENT, onDuplicates);
      window.removeEventListener(OUTBOX_ERROR_EVENT, onError);
    };
  }, [t, tErrors]);

  async function retry() {
    setRetrying(true);
    await retryOutbox(userId);
    window.setTimeout(() => setRetrying(false), 800);
  }

  const pending = summary.pending + summary.needsReview;
  if (online && pending === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3 z-[45] flex justify-center px-3">
      <div className="pointer-events-auto flex w-full max-w-md flex-col gap-2 rounded-2xl border border-border bg-popover/97 p-3.5 shadow-lift backdrop-blur">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
            <CloudOff className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-semibold text-foreground">
              {online ? t("pending", { count: pending }) : t("title")}
            </p>
            <p className="mt-0.5 text-[11px] leading-5 text-muted-foreground">
              {t("queueNote")}
            </p>
            {online && summary.pending > 0 ? (
              <p className="mt-1 text-[10px] text-muted-foreground">
                {t("pending", { count: summary.pending })}
              </p>
            ) : null}
            {summary.needsReview > 0 ? (
              <p className="mt-1 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                {t("needsReview", { count: summary.needsReview })}
              </p>
            ) : null}
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void retry()}
            disabled={!online || retrying}
            className="h-8 shrink-0 gap-1.5 text-[10px]"
          >
            {retrying ? <Spinner /> : <RefreshCw className="h-3 w-3" aria-hidden="true" />}
            {t("retry")}
          </Button>
        </div>
      </div>
    </div>
  );
}
