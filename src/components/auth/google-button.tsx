"use client";

import { useEffect, useState } from "react";
import { signIn } from "next-auth/react";
import { useTranslations } from "next-intl";
import { Chrome, Copy, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { isInAppBrowser } from "@/lib/in-app-browser";
import { Button } from "@/components/ui/button";

export function GoogleButton({ disabled = false }: { disabled?: boolean }) {
  const t = useTranslations("Auth");
  const [inApp, setInApp] = useState(false);
  const [android, setAndroid] = useState(false);

  useEffect(() => {
    const ua = navigator.userAgent;
    setInApp(isInAppBrowser(ua));
    setAndroid(/android/i.test(ua));
  }, []);

  function startSignIn() {
    const redirectTo = window.location.pathname + window.location.search;
    void signIn("google", { redirectTo });
  }

  function openInBrowser() {
    const url = new URL(window.location.href);
    const scheme = url.protocol.replace(":", "");
    window.location.href = `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=${scheme};package=com.android.chrome;end`;
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success(t("linkCopied"));
    } catch {
      toast.error(t("genericError"));
    }
  }

  return (
    <div className="space-y-2.5">
      <Button
        type="button"
        variant="outline"
        className="w-full"
        onClick={startSignIn}
        disabled={disabled}
      >
        <Chrome aria-hidden="true" />
        {t("continueWithGoogle")}
      </Button>
      {inApp ? (
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-3 text-[11px] leading-5 text-amber-900 dark:text-amber-200">
          <p>{t("googleBlockedInApp")}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {android ? (
              <button
                type="button"
                onClick={openInBrowser}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-900/10 px-2.5 py-1.5 font-semibold hover:bg-amber-900/20 dark:bg-amber-200/10 dark:hover:bg-amber-200/20"
              >
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                {t("openInBrowser")}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => void copyLink()}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-900/10 px-2.5 py-1.5 font-semibold hover:bg-amber-900/20 dark:bg-amber-200/10 dark:hover:bg-amber-200/20"
            >
              <Copy className="h-3 w-3" aria-hidden="true" />
              {t("copyLink")}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
