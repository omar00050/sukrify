"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { DataError } from "@/lib/data/errors";

const ERROR_KEYS: Record<string, string> = {
  network_error: "network",
  unauthorized: "unauthorized",
  forbidden: "forbidden",
  not_found: "notFound",
  rate_limited: "rateLimited",
  conflict: "conflict",
  profile_private: "profilePrivate",
  invalid_insulin_type: "invalidInsulin",
  insulin_type_in_use: "insulinInUse",
  payload_too_large: "payloadTooLarge",
};

export function useErrorMessage() {
  const t = useTranslations("Errors");
  return useCallback(
    (error: unknown) => {
      if (error instanceof DataError && ERROR_KEYS[error.code]) {
        return t(ERROR_KEYS[error.code] as never);
      }
      return t("generic");
    },
    [t],
  );
}
